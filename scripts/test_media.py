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
