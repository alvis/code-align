import numpy as np
from scipy.io import wavfile as wav
from pathlib import Path
import json,subprocess
rate=48000
def read(f):
 sr,x=wav.read(f+'.wav')
 assert sr==rate
 return x.astype(np.float32)/32768.
def db(g):return np.power(10,g/20)
def sm(z):
 return .5-.5*np.cos(np.pi*np.clip(z,0,1))
def idx(t):return round(rate*t)
raw=read('read-1')
pickup=read('delta')*db(-1.1)
cues=json.load(open('cues.json'))
ends=np.loadtxt('pauses-1')
music=read('score')
fx=read('effects')
# Enter each phrase after its wipe. Preserve the recorded voice and breathe between clauses.
cuts=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,22,23,24,25,26,27,28]
targ=[.33,2.4, 4.95,7.15, 9.42,11.26, 15.96,18.77, 22.34,25.37, 27.93,30.13,
34.35,36.8, 39.65, 45.03,48.04, 54.51,57.85, 61.46,64.96, 68.94,72.02, 76.38,80.12, 84.32,87.42]
track=np.zeros(rate*90,np.float32)
env=np.zeros_like(track)
last=0
timings=[]
for n,(i,j,t) in enumerate(zip(cuts,cuts[1:],targ)):
 if n in [6,7,14,17,18]:
  if n in [7,18]: continue
  a,b,t={6:(0,4.827,15.98),14:(4.855,9.18,39.16),17:(9.27,15.12,54.23)}[n]
  k=idx(t)
  clip=pickup[idx(a):idx(b)].copy()
  clip[-480:]*=sm(np.arange(480)/480)[::-1]
  if n!=6:clip[:480]*=sm(np.arange(480)/480)
  track[k:k+len(clip)]=clip
  out=t+b-a
  timings.append((a,b,t,out))
  r=np.arange(idx(t-.3),idx(out+.62))
  env[r]=np.maximum(env[r],np.minimum(sm((r/rate-t+.3)/.30),sm((out+.62-r/rate)/.58)))
  continue
 a=0 if not i else ends[i-1][0]
 b=ends[j-1][0]-ends[j-1][1]
 left=0 if not i else min(.17,ends[i-1][1]*.45)
 right=min(.16,ends[j-1][1]*.45)
 clip=raw[idx(a-left):idx(b+right)].copy()
 ramp=sm(np.arange(idx(.02))/idx(.02))
 clip[-len(ramp):]*=ramp[::-1]
 if i:clip[:len(ramp)]*=ramp
 k=idx(t-left)
 assert k>=last, (n,last-k)
 track[k:k+len(clip)]=clip
 last=k+len(clip)
 out=t+b-a
 timings.append((a,b,t,out))
 r=np.arange(idx(t-.33),idx(out+.62))
 r=r[(r>=0)&(r<len(env))]
 env[r]=np.maximum(env[r],np.minimum(sm((r/rate-t+.33)/.30),sm((out+.62-r/rate)/.58)))
 print('%2d %.2f–%.2f → %.2f–%.2f'%(n+1,a,b,t,out))
Path('timings.json').write_text(json.dumps(timings))
x=np.arange(len(track),dtype='float32')/rate
bed_gain=1.8-4.4*env+1.35*sm((x-88.4)/.8)
bed=music*db(bed_gain[:,None])*(1-sm((x[:,None]-88.95)/1.05))
mix=bed+(fx*db(-6)+track*db(4.7))[:,None]
wav.write('mix-raw.wav',rate,mix.astype(np.float32))
subprocess.run(['ffmpeg','-v','error','-y','-i','mix-raw.wav','-af','alimiter=limit=0.804:level=false:attack=4:release=80:latency=1,apad,atrim=duration=90','-ar','48000','-c:a','pcm_s24le','mix.wav'],check=True)
