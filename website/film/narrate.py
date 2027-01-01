"""Generate the code-align film narration via the authenticated ElevenLabs API."""
import base64,json,os,re,sys,shutil,urllib.request,urllib.error
from pathlib import Path
from subprocess import check_output
import subprocess
os.chdir(Path(__file__).resolve().parent)
if not all(shutil.which(name) for name in ('ffmpeg','ffprobe')):
    sys.exit('Install FFmpeg with ffprobe before creating the narration.')
if not Path('demo.mp4').is_file():sys.exit('Keep demo.mp4 in the same directory as this script.')
key=os.getenv('ELEVENLABS_API_KEY','').strip()
if not key:
    sys.exit('Missing the ELEVENLABS_API_KEY secret for api.elevenlabs.io.')
voice=os.getenv('ELEVENLABS_VOICE_ID','JBFqnCBsd6RMkjVDRZzb')
assert re.fullmatch('[a-zA-Z0-9_-]{12,64}',voice)
model='eleven_multilingual_v2'
cues=json.loads(Path('cues.json').read_text())
folder=Path('speech-'+voice)
folder.mkdir(exist_ok=True)
lines=[s.replace('Code-align','Code Align').replace('code-align init','code align init') for t,title,s in cues]
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):return None
client = urllib.request.build_opener(NoRedirect)
def request(data):
    target='https://api.elevenlabs.io/v1/text-to-speech/'+voice+'/with-timestamps?output_format=mp3_44100_128'
    req=urllib.request.Request(target, data=json.dumps(data).encode(),headers={'xi-api-key':key,'Content-Type':'application/json','Accept':'application/json'})
    try:
        return json.load(client.open(req,timeout=90))
    except urllib.error.HTTPError as e:
        try:
            detail=json.loads(e.read()).get('detail',{})
            status=detail.get('status','') if isinstance(detail,dict) else ''
            if not re.fullmatch('[a-zA-Z_]{1,64}',status):status=''
        except Exception:status=''
        sys.exit('ElevenLabs request failed. HTTP %d %s'%(e.code,status))
    except Exception as e:
        sys.exit('ElevenLabs connection failed. '+type(e).__name__)
for i,(seconds,title,_) in enumerate(cues):
    slot=(cues[i+1][0] if i<len(cues)-1 else 90)-seconds
    payload={'text':lines[i],'model_id':model,'voice_settings':{'stability':0.62,'similarity_boost':0.77,'style':0.08,'use_speaker_boost':True,'speed':1.0}}
    if i>0:payload['previous_text']=lines[i-1]
    if i+1<len(cues):payload['next_text']=lines[i+1]
    stem=folder/('%02d'%(i+1))
    dest=stem.with_suffix('.mp3')
    if not dest.exists():
        result=request(payload)
        audio=base64.b64decode(result['audio_base64'],validate=True)
        if not audio:sys.exit('Empty response from ElevenLabs.')
        stem.with_suffix('.json').write_text(json.dumps(result.get('alignment')))
        dest.write_bytes(audio)
    dur=float(check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(dest)]))
    print('%02d  %.2f s in %.2f s'%(i+1,dur,slot),flush=True)


def duration(p):
    return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(p)]))

cmd=['ffmpeg','-nostdin','-loglevel','error','-y','-i','demo.mp4']
filters=['[0:a]aresample=48000,volume=-9dB[bed]']
mix=['[bed]']
for i,(start,_,text) in enumerate(cues):
    p=folder/('%02d.mp3'%(i+1))
    d=duration(p)
    target=(cues[i+1][0] if i<len(cues)-1 else 89.3)-start-.42
    speed=max(1,d/target)
    if speed>1.18:print('Review the faster delivery in scene',i+1)
    cmd+=['-i',str(p)]
    offset=round(1000*(start+min(.4,.2+max(0,target-d)*.18)))
    filters.append('[%d:a]aresample=48000,atempo=%.6f,aformat=channel_layouts=mono,loudnorm=I=-17:TP=-2:LRA=8,aresample=48000,pan=stereo|c0=c0|c1=c0,adelay=%d:all=1[v%d]'%(i+1,speed,offset,i))
    mix.append('[v%d]'%i)
filters.append(''.join(mix)+'amix=inputs=%d:normalize=0:duration=first,alimiter=limit=0.86:latency=1:level=false[m]'%len(mix))
file='code-align-narrated.mp4'
cmd+=['-filter_complex',';'.join(filters),'-map','0:v','-map','[m]','-c:v','copy','-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart','-metadata','title=code-align | The missing guide and the Lean proof',file]
subprocess.run(cmd,check=True)
assert abs(duration(file)-90)<.05
print('Mixed',file)
