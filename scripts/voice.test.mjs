import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {transcribeTelegramVoice} from '../lib/voice.js';

test('Opus → PCM → резервное распознавание при отказе Qwen',async t=>{
  const ogg=execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','sine=frequency=480:duration=1','-c:a','libopus','-f','ogg','pipe:1']);
  const env={QWEN_API_KEY:'test',QWEN_API_URL:'https://test.invalid',OPENROUTER_API_KEY:'test'};
  const original=process.env;
  process.env={...env};
  t.after(()=>{process.env=original});
  let calls=0;
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    if(++calls===1)return new Response(ogg);
    const parts=JSON.parse(opts.body).messages[0].content;
    const audio=parts.find(p=>p.type==='input_audio').input_audio;
    const wav=Buffer.from(audio.data.split(',').at(-1),'base64');
    assert.equal(wav.subarray(0,4).toString(),'RIFF');
    assert.equal(wav.readUInt32LE(24),16000);
    assert.equal(wav.length,32044);
    if(calls===2){
      assert.match(audio.data,/^data:audio\/wav;base64,/);
      return Response.json({}, {status:429});
    }
    assert.equal(audio.format,'wav');
    return Response.json({choices:[{message:{content:'Тест'}}]});
  });
  assert.equal(await transcribeTelegramVoice('voice/test.oga'),'Тест');
  assert.equal(calls,3);
});
