"""Produce subtle mechanical UI sounds and mux an optional stock ElevenLabs read.
No credentials are stored here. The default preview makes no API calls.
"""
import argparse, array, json, math, os, pathlib, random, subprocess, sys, wave, re
P=pathlib.Path
rate=48000
rng=random.Random(77)
def run(*args,**kw):
    return subprocess.run(args,check=True,**kw)
def foley():
    track=array.array('f',[0])*(90*rate)
    def hit(t,duration,volume,typ):
        j=int(t*rate)
        high=low=0
        for k in range(int(rate*duration)):
            u=k/(rate*duration)
            v=rng.uniform(-1,1)
            low=low*.97+v*.03
            high=high*.66+v*.34
            if typ=='page':
                x=(high-low)*math.sin(math.pi*u)**2*(.86+.14*math.sin(u*51))
            elif typ=='key':
                x=(high+.16*v)*min(1,u*70)*math.exp(-u*9)
            else:
                x=(low*4+high*.4)*min(1,u*120)*math.exp(-u*7)
            track[j+k]+=x*volume
    for cut in (4.5,9,15.5,22,27.5,34,39,44.5,54,61,68.5,76,84):
        hit(cut-.285,.52,.067,'page')
        hit(cut+.16,.11,.25,'stop')
    for t in (.53,1.04,5.68,10.78,15.78,16.5,19.1,23.68,24.1,29.23,29.94,31.3,34.17,36.44,40.3,42.26,44.87,46.72,49.42,51.1,55.5,57.75,61.16,64.3,70.1,71.25,72.75,77.36,79.1,80.4,84.8):
        hit(t,.14,.36,'stop')
        hit(t+.063,.05,.13,'key')
    for t,n in ((22.23,15),(27.73,17),(34.26,16),(68.77,12),(84.84,9)):
        for k in range(n): hit(t+.90*k/n+rng.uniform(0,.02),.055,.16+rng.random()*.14,'key')
    for t in (29.25,36.42):hit(t,.13,.41,'stop')
    with wave.open('effects.wav','wb') as out:
        out.setparams((1,2,rate,0,'NONE','NONE'))
        out.writeframes(array.array('h',(round(max(-1,min(1,x))*31000) for x in track)).tobytes())

foley()
