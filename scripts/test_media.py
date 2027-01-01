import unittest
from api.media import allowed, candidates, extension, CDNS, SITES

class MediaTest(unittest.TestCase):
    def test_files(self):
        for kind,data,ext in [('image',b'\xff\xd8\xff','jpg'),('audio',b'ID3','mp3'),('video',b'0000ftyp','mp4')]:
            self.assertEqual(extension(data,kind),ext)
        with self.assertRaises(ValueError):
            extension(b'<html>Sign in','video')
    def test_sources(self):
        for source in SITES:
            root=CDNS[source][0]
            self.assertTrue(allowed('https://cdn.'+root+'/test',CDNS[source]))
            self.assertFalse(allowed('https://'+root+'.example.com',CDNS[source]))
            self.assertFalse(allowed('https://'+root+'@localhost/a',CDNS[source]))
    def test_public_tags(self):
        for source,kind in [('pinterest','image'),('threads','video'),('instagram','image'),('tiktok','video'),('vk','audio'),('yandex','audio')]:
            url='https://'+CDNS[source][0]+'/file'
            html=f'<meta property="og:{kind}" content="{url}"/>'
            self.assertEqual(next(candidates(html,'auto',source))[0],url)
            self.assertEqual(list(candidates(html.replace(url,'http://localhost'),'auto',source)),[])

    def test_login_page(self):
        logo='<meta property="og:image" content="https://static.cdninstagram.com/rsrc.php/icon.webp">'
        login='<meta property="og:title" content="Threads • Log in">'
        for page in (logo,login+logo.replace('rsrc.php','content')):
            self.assertEqual(list(candidates(page,'auto','threads')),[])

    def test_real_audio(self):
        import subprocess
        from imageio_ffmpeg import get_ffmpeg_exe
        from api.media import to_mp3
        clip=subprocess.check_output([get_ffmpeg_exe(),'-v','error','-f','lavfi','-i',
            'sine=frequency=500:duration=1','-c:a','aac','-movflags','frag_keyframe+empty_moov',
            '-f','mp4','pipe:1'])
        self.assertGreater(len(to_mp3(clip,'mp4')),15000)

    def test_delivery(self):
        from unittest.mock import patch
        from io import BytesIO
        from api.media import send
        with patch('api.media.build_opener') as opener:
            for ext,method in [('mp3','sendAudio'),('mp4','sendVideo'),('jpg','sendDocument')]:
                opener.return_value.open.return_value=BytesIO(b'{"ok":true}')
                send('test',123,b'file-content',ext)
                req=opener.return_value.open.call_args.args[0]
                self.assertTrue(req.full_url.endswith('/'+method))
                self.assertIn(b'file-content',req.data)
                self.assertIn(b'\r\n123\r\n',req.data)

    def test_pair(self):
        from api.media import formats,merge
        from imageio_ffmpeg import get_ffmpeg_exe
        import subprocess
        def clip(source,codec):
            return subprocess.check_output([get_ffmpeg_exe(),'-v','error','-f','lavfi','-i',
                source,'-t','1','-c',codec,'-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'])
        video=clip('color=size=160x90','libx264')
        audio=clip('sine=frequency=400','aac')
        base=dict(protocol='https',url='https://cdn.googlevideo.com/a')
        rows=[dict(base,ext='mp4',vcodec='avc1',acodec='none'),dict(base,ext='m4a',vcodec='none')]
        self.assertEqual(formats(rows,'youtube','video')[0][0],'pair')
        rows[1]['has_drm']=True
        self.assertEqual(formats(rows,'youtube','video'),[])
        merged=merge(video,audio)
        self.assertIn(b'soun',merged)
        self.assertIn(b'vide',merged)

    def test_alternate(self):
        from api.media import resolve
        from unittest.mock import patch
        opts=[('video',('https://cdn.pinimg.com/'+x,'ua',0)) for x in ('a','b')]
        with patch('api.media.extract',return_value=opts), patch('api.media.read',
            side_effect=[OverflowError(),(b'0000ftyp','')]) as get:
            self.assertEqual(resolve('https://pinterest.com/pin/123','pinterest','video')[1],'mp4')
            self.assertEqual(get.call_count,2)

    def test_telegram_format_rejection(self):
        from urllib.error import HTTPError
        from unittest.mock import patch
        from io import BytesIO
        from api.media import send
        with patch('api.media.build_opener') as opener:
            op=opener.return_value.open
            op.side_effect=[HTTPError('',400,'',{},BytesIO(b'{"description":"Bad Request: VIDEO_CONTENT_TYPE_INVALID"}')),BytesIO(b'{"ok":true}')]
            send('test',123,b'content','mp4')
            self.assertTrue(op.call_args.args[0].full_url.endswith('/sendDocument'))

    def test_tiktok_shortlink_native_transfer(self):
        from api.media import resolve
        from unittest.mock import patch
        with patch('api.media.native_video',return_value=(b'file','mp4')) as transfer:
            link='https://vm.tiktok.com/example/'
            self.assertEqual(resolve(link,'tiktok','auto'),(b'file','mp4'))
            transfer.assert_called_once_with(link,'tiktok','auto')
