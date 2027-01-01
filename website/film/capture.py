from pathlib import Path
import tempfile,os,subprocess,json,shutil,time,pty,errno
os.environ.update(GIT_AUTHOR_DATE="2026-12-01T00:00:00Z",GIT_COMMITTER_DATE="2026-12-01T00:00:00Z")
here=Path(__file__).resolve().parent
folder=here/'captures'
folder.mkdir(exist_ok=True)
cli=Path(os.environ.get('CODE_ALIGN_BIN', str(here.parent.parent/'bin/cli.js'))).resolve()
def run(root,*args):
 env=os.environ.copy()
 env['PATH']=str(root/'bin')+os.pathsep+env['PATH']
 env['NO_COLOR']='1'
 a,b=pty.openpty()
 t=time.monotonic()
 proc=subprocess.Popen(args,stdout=b,stderr=subprocess.PIPE,stdin=subprocess.DEVNULL,cwd=root,env=env)
 os.close(b)
 output=b''
 try:
  while part:=os.read(a,4096):output+=part
 except OSError as e:
  if e.errno!=errno.EIO:raise
 os.close(a)
 err=proc.communicate()[1];elapsed=round(time.monotonic()-t,3)
 return dict(argv=list(args),output=output.decode().replace('\r\n','\n'),error=err.decode(),status=proc.returncode,seconds=elapsed)
policy="""# Publishing packages

Every package with an entry point must have a guide.
A package named search must be allowed to have an entry point.
"""
(folder/'CONTRIBUTING.md').write_text(policy)
for take in (1,2):
 with tempfile.TemporaryDirectory() as d:
  root=Path(d)
  (root/'bin').mkdir()
  (root/'bin'/'code-align').symlink_to(cli)
  def write(file,value):
   p=root/file;p.parent.mkdir(exist_ok=True,parents=True);p.write_text(value)
  def git(*args):
   subprocess.run(['git',*args],cwd=root,check=True,stdout=subprocess.DEVNULL)
  def record(name,*args,status=0):
   r=run(root,*args)
   assert r['status']==status,r
   path=folder/(name+'.json')
   if take==1:path.write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
   else:
    old=json.loads(path.read_text())
    assert all(r[k]==old[k] for k in ['argv','output','error','status'])
   if take==1 and name in ['fail','pass','contradiction']: print(name,r['output'])
  git('init','-q','-b','main')
  write('alignment.config.ts',"export default {decisions: ['CONTRIBUTING.md'], replacement: 'whole', vocabulary: {package: {'entry point':'packages/{name}/index.ts', guide:'docs/{name}/index.md'}}, sources: {file: true}}\n")
  write('CONTRIBUTING.md',policy)
  write('packages/search/index.ts','export const search = (query: string) => query.trim()\n')
  guide='docs/search/index.md'
  write(guide,'# Search\n')
  git('add','alignment.config.ts','CONTRIBUTING.md','docs','packages')
  git('-c','user.name=Reviewer','-c','user.email=reviewer@example.org','commit','-qm','Publish search')
  git('checkout','-qb','update-guides')
  record('list','code-align','list')
  record('rm','git','rm',guide)
  record('diff','git','diff','--name-status','main')
  record('fail','code-align','check','--base','main',status=1)
  record('facts','code-align','facts','file')
  record('failed-json','code-align','check','--base','main','--format','json',status=1)
  write(guide,'# Search\n\nImport the search function from the package entry point.\n')
  record('add','git','add',guide)
  record('pass','code-align','check','--base','main')
  write('CONTRIBUTING.md',policy + "No package may have a guide.\n")
  record('contradiction','code-align','list',status=1)
print('Matched two independent runs')
