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
          'allowed_extractors':['Youtube','TikTok','TikTokVM','Instagram','Pinterest','Soundcloud'],
          'logger':Silent(),'skip_download':True,'ignore_no_formats_error':True,
          'geo_bypass':False,'usenetrc':False}
    with YoutubeDL(opts) as engine:
        info=engine.extract_info(url,download=False)
    if info and info.get('entries'):
        info=next(iter(info['entries']),None)
    if not info or info.get('is_live') or info.get('availability') in ('premium_only','subscriber_only','needs_auth','private'):
        return
    audio=kind=='audio' or site=='soundcloud'
    fallback=None
    for f in reversed(info.get('formats') or []):
        if f.get('has_drm') or f.get('protocol')!='https' or (f.get('filesize') or 0)>LIMIT:
            continue
        if site=='soundcloud' and f.get('format_id')!='download':
            continue
        if audio and site!='soundcloud' and f.get('vcodec')!='none':
            if (not fallback and f.get('ext')=='mp4' and f.get('acodec')!='none'
                    and allowed(f['url'],CDNS[site]+SITES[site])):
                fallback=f['url'],'video',(f.get('http_headers') or {}).get('User-Agent',USER_AGENT)
            continue
        if not audio and ('none' in (f.get('vcodec'),f.get('acodec')) or f.get('ext')!='mp4'):
            continue
        if allowed(f['url'],CDNS[site]+SITES[site]):
            return f['url'],'audio' if audio else 'video',(f.get('http_headers') or {}).get('User-Agent',USER_AGENT)

    return fallback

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

def resolve(url,site,kind):
    if not allowed(url,SITES[site]) or kind not in ('image','video','audio','auto'):
        raise ValueError('source')
    page=None
    if urlsplit(url).hostname in ('pin.it','vm.tiktok.com','vt.tiktok.com','on.soundcloud.com'):
        page,url=read(url,SITES[site],4500000)
    try:
        choice=extract(url,site,kind)
    except Exception:
        choice=None
    if not choice:
        if site in ('youtube','soundcloud') and kind!='image': raise ValueError('unavailable')
        if not page: page,url=read(url,SITES[site],4500000)
        choice=next(candidates(page.decode('utf8','replace'),kind,site),None)
    if not choice and kind=='audio' and site in ('instagram','threads','tiktok','pinterest'):
        choice=next(candidates(page.decode('utf8','replace'),'video',site),None)
    if not choice: raise ValueError('unavailable')
    source,typ,agent=choice
    content,_=read(source,CDNS[site]+SITES[site],LIMIT,agent)
    ext=extension(content,typ)
    if kind=='audio' and (typ=='video' or ext=='webm'):
        return to_mp3(content,ext),'mp3'
    return content,ext

def to_mp3(content,ext):
    from imageio_ffmpeg import get_ffmpeg_exe
    with tempfile.NamedTemporaryFile() as src:
        src.write(content)
        src.flush()
        result=subprocess.run([
            get_ffmpeg_exe(),'-nostdin','-v','error','-protocol_whitelist','file',
            '-f','mov' if ext=='mp4' else 'matroska','-i',src.name,
            '-map','0:a:0','-map_metadata','-1','-ac','2','-b:a','160k',
            '-fs',str(LIMIT+1),'-f','mp3','pipe:1'],
            stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=12,check=True)
    if len(result.stdout)>=LIMIT: raise OverflowError()
    if extension(result.stdout,'audio')!='mp3': raise ValueError('audio')
    return result.stdout

def send(token,uid,data,ext):
    boundary=uuid4().hex
    field='audio' if ext in ('mp3','m4a') else 'video' if ext=='mp4' else 'document'
    method='send'+field.title()
    prefix=(f'--{boundary}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n{uid}\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="media.{ext}"\r\n'
            'Content-Type: application/octet-stream\r\n\r\n').encode()
    body=prefix+data+f'\r\n--{boundary}--\r\n'.encode()
    req=Request('https://api.telegram.org/bot'+token+'/'+method,data=body,headers={'Content-Type':'multipart/form-data; boundary='+boundary})
    with build_opener(NoRedirect).open(req,timeout=16) as res:
        if not json.load(res).get('ok'): raise ValueError('telegram')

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
            data,ext=resolve(payload['url'],payload['site'],payload['kind'])
        except OverflowError: return self.reply(200,'size')
        except Exception: return self.reply(200,'unavailable')
        try:
            send(token,payload['uid'],data,ext)
        except Exception:return self.reply(200,'telegram')
        self.reply(200,'sent')
