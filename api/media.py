"""Private media worker for the Telegram webhook. No browser sessions or cookies."""
import hmac
import subprocess
import tempfile
import json
import os
import re
import time
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler
from urllib.error import HTTPError
from urllib.parse import urlsplit, urljoin
from urllib.request import Request, HTTPRedirectHandler, build_opener
from uuid import uuid4

LIMIT = 49 * 1024 * 1024
SITES = {
    'youtube': ('youtube.com','youtu.be'),
    'instagram': ('instagram.com',),
    'threads': ('threads.net','threads.com'),
    'tiktok': ('tiktok.com',),
    'pinterest': ('pinterest.com','pinterest.ru','pin.it'),
    'soundcloud': ('soundcloud.com',),
    'vk': ('vk.com','vk.ru','vkvideo.ru','music.vk.com'),
    'yandex': ('music.yandex.ru','music.yandex.com','music.yandex.kz','music.yandex.by'),
}
CDNS = {
    'youtube': ('googlevideo.com','ytimg.com'),
    'instagram': ('cdninstagram.com','fbcdn.net'),
    'threads': ('cdninstagram.com','fbcdn.net'),
    'tiktok': ('tiktokcdn.com','tiktokcdn-us.com','tiktokcdn-eu.com','tiktokv.com','muscdn.com','ibytedtos.com'),
    'pinterest': ('pinimg.com',),
    'soundcloud': ('sndcdn.com',),
    'vk': ('userapi.com','vkuseraudio.net','vkuseraudio.com','vk-cdn.net'),
    'yandex': ('storage.yandex.net','music.yandex.net','yandexmusic.ru'),
}
USER_AGENT = 'Mozilla/5.0 (compatible; DnevnikMedia/1.0)'

def allowed(url, domains):
    p = urlsplit(url)
    return (p.scheme == 'https' and not p.username and not p.password and p.port in (443,None)
            and p.hostname and re.fullmatch('[a-z0-9.-]+',p.hostname)
            and any(p.hostname == d or p.hostname.endswith('.'+d) for d in domains))

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None

def read(url, domains, limit, agent=USER_AGENT):
    opener=build_opener(NoRedirect)
    for _ in range(5):
        if not allowed(url, domains):
            raise ValueError('source')
        try:
            response=opener.open(Request(url,headers={'User-Agent':agent}),timeout=7)
        except Exception as e:
            if getattr(e,'code',0) in (301,302,303,307,308):
                url=urljoin(url,e.headers['Location'])
                continue
            raise
        with response:
            if int(response.headers.get('Content-Length') or 0)>limit:
                raise OverflowError()
            data=response.read(limit+1)
            if len(data)>limit:
                raise OverflowError()
            return data,url
    raise ValueError('redirect')

class Meta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items={}
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        key=a.get('property') or a.get('name')
        if tag=='meta' and key and a.get('content'):
            self.items.setdefault(key,a['content'])

def candidates(page,kind,site):
    parser=Meta()
    parser.feed(page)
    meta=parser.items
    if site in ('threads','instagram') and re.search(
            r'log in|sign in|войти|вход в|login',meta.get('og:title',''),re.I):
        return
    types=[kind] if kind!='auto' else ['audio'] if site in ('vk','yandex','soundcloud') else ['video','image']
    for typ in types:
        for suffix in (':secure_url',':url',''):
            link=meta.get('og:'+typ+suffix)
            if link and allowed(link,CDNS[site]+SITES[site]):
                if site in ('threads','instagram') and urlsplit(link).path.startswith('/rsrc.php/'):
                    continue
                yield link,typ,USER_AGENT
                break

def extract(url,site,kind):
    from yt_dlp import YoutubeDL
    if site not in ('youtube','tiktok','instagram','pinterest','soundcloud') or kind=='image':
        return
    opts={'quiet':True,'no_warnings':True,'cachedir':False,'noplaylist':True,
          'playlistend':1,'socket_timeout':5,'retries':0,'extractor_retries':0,
          'allowed_extractors':['Youtube','TikTok',r'vm\.tiktok','Instagram','Pinterest','Soundcloud'],
          'logger':Silent(),'skip_download':True,'ignore_no_formats_error':True,
          'geo_bypass':False,'usenetrc':False}
    with YoutubeDL(opts) as engine:
        info=engine.extract_info(url,download=False)
    if info and info.get('entries'):
        info=next(iter(info['entries']),None)
    if not info or info.get('is_live') or info.get('availability') in ('premium_only','subscriber_only','needs_auth','private'):
        return
    return formats(info.get('formats') or [],site,kind)

def formats(rows,site,kind):
    audio=kind=='audio' or site=='soundcloud'
    options,video_only,audio_only=[],[],[]
    oversized=False
    for f in reversed(rows):
        if f.get('has_drm') or f.get('protocol')!='https' or not allowed(f.get('url',''),CDNS[site]+SITES[site]):
            continue
        if site=='soundcloud' and f.get('format_id')!='download':
            continue
        size=f.get('filesize') or 0
        if size>LIMIT:
            oversized=True
            continue
        src=(f['url'],(f.get('http_headers') or {}).get('User-Agent',USER_AGENT),size)
        if f.get('vcodec')=='none' or site=='soundcloud':
            if audio: options.append(('audio',src))
            elif f.get('ext')=='m4a': audio_only.append(src)
        elif f.get('ext')=='mp4':
            if f.get('acodec')=='none':
                if not audio and (f.get('vcodec') or '').startswith('avc'):
                    video_only.append(src)
            else:
                options.append(('video',src))
    if audio:
        options.sort(key=lambda item:item[0]!='audio')
    elif audio_only:
        for video in video_only:
            sound=next((a for a in audio_only if a[2]+video[2]<=LIMIT),None)
            if sound: options.append(('pair',video,sound))
            else: oversized=True
    if not options and oversized: raise OverflowError()
    return options

def merge(video,audio):
    from imageio_ffmpeg import get_ffmpeg_exe
    with tempfile.TemporaryDirectory() as folder:
        args=[get_ffmpeg_exe(),'-nostdin','-v','error']
        for name,content in [('video',video),('audio',audio)]:
            path=os.path.join(folder,name)
            with open(path,'wb') as stream: stream.write(content)
            args.extend(['-protocol_whitelist','file','-f','mov','-i',path])
        out=os.path.join(folder,'clip.mp4')
        subprocess.run(args+['-map','0:v:0','-map','1:a:0','-c','copy','-map_metadata','-1',
                             '-movflags','+faststart',out],timeout=8,check=True,stderr=subprocess.DEVNULL)
        if os.path.getsize(out)>LIMIT: raise OverflowError()
        with open(out,'rb') as stream: return stream.read()

class Silent:
    def debug(self,*args): pass
    info=warning=error=debug

def extension(data,kind):
    if kind=='image':
        if data.startswith(b'\xff\xd8\xff'): return 'jpg'
        if data.startswith(b'\x89PNG\r\n\x1a\n'): return 'png'
        if data[8:12]==b'WEBP': return 'webp'
    if kind=='audio':
        if data.startswith((b'ID3',b'\xff\xfb',b'\xff\xf3',b'\xff\xf2')): return 'mp3'
        if data.startswith(b'fLaC'): return 'flac'
        if data.startswith(b'OggS'): return 'ogg'
        if data[8:12]==b'WAVE': return 'wav'
        if data.startswith(b'\x1aE\xdf\xa3'):return 'webm'
    if kind in ('audio','video') and data[4:8]==b'ftyp':
        return 'mp4' if kind=='video' else 'm4a'
    raise ValueError('format')

def native_video(url,site,kind):
    """Keep extraction and transfer inside the same yt-dlp instance."""
    from yt_dlp import YoutubeDL
    def select(info):
        if info.get('is_live') or info.get('availability') in ('private','premium_only','subscriber_only','needs_auth'):
            return
        for f in reversed(info.get('formats') or []):
            if (f.get('protocol')=='https' and f.get('ext')=='mp4'
                    and not f.get('has_drm') and not f.get('fragments')
                    and f.get('vcodec')!='none' and f.get('acodec')!='none'
                    and (f.get('filesize') or 0)<=LIMIT
                    and allowed(f.get('url',''),SITES[site]+CDNS[site])):
                yield f
                return
    def enforce_size(progress):
        if (progress.get('downloaded_bytes') or 0)>LIMIT:
            raise OverflowError()
    with tempfile.TemporaryDirectory() as folder:
        path=os.path.join(folder,'clip.mp4')
        opts={'format':select,'outtmpl':path,'quiet':True,'no_warnings':True,
              'logger':Silent(),'cachedir':False,'noplaylist':True,'playlist_items':'1',
              'max_filesize':LIMIT,'progress_hooks':[enforce_size],'socket_timeout':7,
              'retries':1,'extractor_retries':0,'geo_bypass':False,'usenetrc':False,
              'allowed_extractors':{'tiktok':[r'vm\.tiktok','TikTok'],
                  'instagram':['Instagram'],'youtube':['Youtube']}[site]}
        with YoutubeDL(opts) as engine:
            engine.extract_info(url,download=True)
        with open(path,'rb') as stream:
            content=stream.read(LIMIT+1)
        if len(content)>LIMIT: raise OverflowError()
        ext=extension(content,'video')
        if kind=='audio': return to_mp3(content,ext),'mp3'
        return content,ext

def resolve(url,site,kind,mp3=False):
    if site=='pinterest' and allowed(url,('i.pinimg.com','v.pinimg.com')):
        typ='video' if urlsplit(url).hostname=='v.pinimg.com' else 'image'
        if kind not in ('auto',typ) and not (kind=='audio' and typ=='video'):
            raise ValueError('format')
        data,_=read(url,CDNS[site],LIMIT)
        ext=extension(data,typ)
        return (to_mp3(data,ext),'mp3') if kind=='audio' else (data,ext)
    if not allowed(url,SITES[site]) or kind not in ('image','video','audio','auto'):
        raise ValueError('source')
    if (site in ('tiktok','instagram','youtube') and kind in ('auto','video','audio')
            and (site!='youtube' or kind!='audio')):
        try:
            return native_video(url,site,kind)
        except (OverflowError,subprocess.SubprocessError):
            raise
        except Exception:
            pass
    page=None
    if urlsplit(url).hostname in ('pin.it','vm.tiktok.com','vt.tiktok.com','on.soundcloud.com'):
        page,url=read(url,SITES[site],4500000)
    try:
        choices=extract(url,site,kind) or []
    except OverflowError:
        raise
    except Exception:
        choices=[]
    if not choices:
        if site in ('youtube','soundcloud') and kind!='image': raise ValueError('unavailable')
        if not page: page,url=read(url,SITES[site],4500000)
        html=page.decode('utf8','replace')
        links=list(candidates(html,kind,site))
        if not links and kind=='audio' and site in ('instagram','threads','tiktok','pinterest'):
            links=list(candidates(html,'video',site))
        if links and links[0][1]=='video':
            links=[x for x in links if x[1]=='video']
        choices=[(typ,(src,agent,0)) for src,typ,agent in links]
    domains=CDNS[site]+SITES[site]
    error=ValueError('unavailable')
    started=time.monotonic()
    for typ,src,*extra in choices[:3]:
        if time.monotonic()-started>14: break
        try:
            content,_=read(src[0],domains,LIMIT,src[1])
            if typ=='pair':
                sound=extra[0]
                audio,_=read(sound[0],domains,LIMIT-len(content),sound[1])
                return merge(content,audio),'mp4'
            ext=extension(content,typ)
            if kind=='audio' and (typ=='video' or ext=='webm' or (mp3 and ext!='mp3')):
                return to_mp3(content,ext),'mp3'
            return content,ext
        except (OverflowError,ValueError,OSError,subprocess.SubprocessError) as failure:
            if not isinstance(error,OverflowError): error=failure
    raise error

def to_mp3(content,ext):
    from imageio_ffmpeg import get_ffmpeg_exe
    with tempfile.NamedTemporaryFile() as src:
        src.write(content)
        src.flush()
        result=subprocess.run([
            get_ffmpeg_exe(),'-nostdin','-v','error','-protocol_whitelist','file',
            '-f',{'mp4':'mov','m4a':'mov','webm':'matroska'}.get(ext,ext),'-i',src.name,
            '-map','0:a:0','-map_metadata','-1','-ac','2','-b:a','160k',
            '-fs',str(LIMIT+1),'-f','mp3','pipe:1'],
            stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=12,check=True)
    if len(result.stdout)>=LIMIT: raise OverflowError()
    if extension(result.stdout,'audio')!='mp3': raise ValueError('audio')
    return result.stdout

def send(token,uid,data,ext,document=False):
    boundary=uuid4().hex
    field='document' if document else 'audio' if ext in ('mp3','m4a') else 'video' if ext=='mp4' else 'document'
    method='send'+field.title()
    prefix=(f'--{boundary}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n{uid}\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="media.{ext}"\r\n'
            'Content-Type: application/octet-stream\r\n\r\n').encode()
    body=prefix+data+f'\r\n--{boundary}--\r\n'.encode()
    req=Request('https://api.telegram.org/bot'+token+'/'+method,data=body,headers={'Content-Type':'multipart/form-data; boundary='+boundary})
    try:
        with build_opener(NoRedirect).open(req,timeout=16) as res:
            if not json.load(res).get('ok'): raise ValueError('telegram')
    except HTTPError as exc:
        if exc.code!=400 or field=='document': raise
        description=json.load(exc).get('description','').lower()
        if not any(word in description for word in ('video','audio','media','file type')): raise
        return send(token,uid,data,ext,document=True)

class handler(BaseHTTPRequestHandler):
    def reply(self,status,result):
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(json.dumps({'result':result}).encode())
    def do_GET(self):
        import yt_dlp
        self.reply(200,'ready')
    def do_POST(self):
        token=os.environ.get('TELEGRAM_BOT_TOKEN')
        size=int(self.headers.get('Content-Length') or 0)
        if not token or not 0<size<6000: return self.reply(403,'denied')
        raw=self.rfile.read(size)
        sig=hmac.digest(token.encode(),b'media-v1:'+raw,'sha256').hex()
        if not hmac.compare_digest(sig,self.headers.get('X-Media-Signature','')): return self.reply(403,'denied')
        try:
            payload=json.loads(raw)
            if abs(time.time()-payload['timestamp'])>45 or not str(payload['uid']).isdigit():return self.reply(403,'expired')
            data,ext=resolve(payload['url'],payload['site'],payload['kind'],payload.get('mp3',False))
        except OverflowError: return self.reply(200,'size')
        except TimeoutError: return self.reply(200,'timeout')
        except subprocess.SubprocessError: return self.reply(200,'conversion')
        except Exception as exc:
            status={401:'restricted',403:'restricted',404:'missing',429:'rate'}.get(getattr(exc,'code',None),'unavailable')
            return self.reply(200,status)
        try:
            send(token,payload['uid'],data,ext)
        except Exception:return self.reply(200,'telegram')
        self.reply(200,'sent')
