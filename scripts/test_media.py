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
