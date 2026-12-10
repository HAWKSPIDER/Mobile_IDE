importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js');
let py,mp,dest='o',ns;
const post=(type,d={})=>postMessage({type,dest,...d});
function ask(p){post('input',{prompt:p});const x=new XMLHttpRequest();x.open('GET','input-wait?'+Math.random(),false);x.send();return x.status==200?x.responseText:''}
const SETUP=`import builtins,os,sys,types,reprlib
os.environ['MPLBACKEND']='AGG'
builtins.input=lambda p='': js_input(str(p))
def __vars(g): return [(k,type(v).__name__,reprlib.repr(v)[:70]) for k,v in list(g.items()) if not k.startswith('_') and not isinstance(v,(types.ModuleType,types.FunctionType,type))]
def __lint(s):
    try: compile(s,'x','exec',8192); return None
    except SyntaxError as e: return (e.lineno or 1, e.msg)
def __trace(src,fn,g):
    steps=[]
    def tr(f,ev,arg):
        if f.f_code.co_filename!=fn: return None
        if ev=='line' and len(steps)<4000:
            steps.append((f.f_lineno,[(k,reprlib.repr(v)[:40]) for k,v in list(f.f_locals.items()) if not k.startswith('__') and not callable(v) and not isinstance(v,types.ModuleType)][:12]))
        return tr
    sys.settrace(tr)
    try: exec(compile(src,fn,'exec'),g)
    finally: sys.settrace(None)
    return steps`;
const PLOT=`import sys,io,base64
res=[]
if 'matplotlib.pyplot' in sys.modules:
    import matplotlib.pyplot as plt
    for n in plt.get_fignums():
        b=io.BytesIO(); plt.figure(n).savefig(b,format='png',dpi=110,facecolor='white'); res.append(base64.b64encode(b.getvalue()).decode())
    plt.close('all')
res`;
const nm=x=>x.split(/[=<>~!\[; ]/)[0].toLowerCase();
function clean(m,n){const L=m.trim().split('\n'),i=L.findIndex(l=>l.includes('File "'+n+'"'));return i<0?L.slice(-3).join('\n'):['Traceback (most recent call last):',...L.slice(i)].join('\n')}
const fresh=()=>{ns=py.globals.get('dict')();ns.set('__name__','__main__')};
onmessage=async({data:d})=>{
  try{
    if(d.type=='init'){
      py=await loadPyodide();
      py.setStdout({batched:s=>post('out',{t:s})});py.setStderr({batched:s=>post('out',{t:s,err:1})});
      py.globals.set('js_input',ask);py.runPython(SETUP);
      await py.loadPackage('micropip');mp=py.pyimport('micropip');post('ready');
      for(const p of d.pkgs){try{await mp.install(p)}catch(e){}}
      post('ready',{full:1});
    }else if(d.type=='lint'){
      const r=py.globals.get('__lint')(d.src);post('lint',{r:r&&r.toJs()});
    }else if(d.type=='run'){
      dest=d.dest||'o';let ok=true;const t0=performance.now();
      for(const[n,c]of Object.entries(d.files)){const i=n.lastIndexOf('/');if(i>0)try{py.FS.mkdirTree('/home/pyodide/'+n.slice(0,i))}catch(e){}py.FS.writeFile('/home/pyodide/'+n,c)}
      try{py.runPython("import os;os.chdir("+JSON.stringify('/home/pyodide/'+(d.cwd||''))+")")}catch(e){}
      py.runPython("import sys\nfor k in [k for k,v in list(sys.modules.items()) if str(getattr(v,'__file__','')).startswith('/home/pyodide')]: sys.modules.pop(k,None)");
      try{py.runPython("import pyodide_http;pyodide_http.patch_all()")}catch(e){}
      const src=d.src??d.files[d.name];
      try{
        if(d.debug){const g=py.globals.get('dict')();g.set('__name__','__main__');const st=py.globals.get('__trace')(src,d.name,g).toJs();post('trace',{steps:st});return}
        if(!d.cell||!ns)fresh();
        await py.loadPackagesFromImports(src);await py.runPythonAsync(src,{globals:ns,filename:d.name});
      }catch(e){ok=false;const m=String(e.message);post('out',{t:clean(m,d.name),err:1});const x=m.match(/No module named '(\w+)/);if(x)post('hint',{pkg:x[1]})}
      try{const r=py.runPython(PLOT).toJs();if(r.length)post('plots',{imgs:r})}catch(e){}
      try{post('vars',{v:py.globals.get('__vars')(ns).toJs()})}catch(e){}
      post('done',{ok,ms:performance.now()-t0});
    }else if(d.type=='pip'){
      dest='t';let list=d.pkgs;const keep=n=>list.filter(x=>nm(x)!=nm(n));
      if(d.sub=='install'){
        if(!d.names.length)post('out',{t:'Usage: pip install <name> [-U] [-r requirements.txt]',err:1});
        for(const n of d.names){post('out',{t:'Installing '+n+'…'});d.up?await mp.install.callKwargs(n,{reinstall:true}):await mp.install(n);list=[...keep(n),n];
          if(nm(n)=='requests'&&!list.some(x=>nm(x)=='pyodide-http')){await mp.install('pyodide-http');list.push('pyodide-http');post('out',{t:'Added pyodide-http so requests can reach the web (sites that block browsers still fail).'})}}
        post('out',{t:'✓ installed'});
      }else if(d.sub=='uninstall'){for(const n of d.names){mp.uninstall(n);list=keep(n)}post('out',{t:'✓ removed'})}
      else if(d.sub=='list'||d.sub=='freeze')py.runPython("import micropip\nfor k,v in sorted(micropip.list().items()): print(k+'=='+v.version if "+(d.sub=="freeze"?"True":"False")+" else k+'  '+v.version)".replace('False','False'));
      else if(d.sub=='show')py.runPython("import micropip\nL={k.lower().replace('_','-'):v for k,v in micropip.list().items()}\nfor n in "+JSON.stringify(d.names)+":\n    v=L.get(n.lower().replace('_','-'))\n    print(('Name: '+v.name+'\\nVersion: '+v.version+'\\nSource: '+str(v.source)) if v else n+': not installed')");
      else post('out',{t:'Supported: install, uninstall, list, freeze, show',err:1});
      post('pkgs',{list});post('done',{ok:true});
    }
  }catch(e){if(d.type=='init')post('fail');else if(d.type!='lint'){post('out',{t:String(e.message||e).split('\n').slice(-2).join('\n')+(navigator.onLine?'':'\n(You are offline — only cached packages can install.)'),err:1});post('done',{ok:false})}}
};
