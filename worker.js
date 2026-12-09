importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js');
let py,mp,dest='o';
const post=(type,d={})=>postMessage({type,dest,...d});
function ask(p){post('input',{prompt:p});const x=new XMLHttpRequest();x.open('GET','input-wait?'+Math.random(),false);x.send();return x.status==200?x.responseText:''}
const PLOT=`import sys,io,base64
res=[]
if 'matplotlib.pyplot' in sys.modules:
    import matplotlib.pyplot as plt
    for n in plt.get_fignums():
        b=io.BytesIO(); plt.figure(n).savefig(b,format='png',dpi=110,facecolor='white'); res.append(base64.b64encode(b.getvalue()).decode())
    plt.close('all')
res`;
function clean(m,n){const L=m.trim().split('\n'),i=L.findIndex(l=>l.includes('File "'+n+'"'));return i<0?L.slice(-3).join('\n'):['Traceback (most recent call last):',...L.slice(i)].join('\n')}
onmessage=async({data:d})=>{
  try{
    if(d.type=='init'){
      py=await loadPyodide();
      py.setStdout({batched:s=>post('out',{t:s})});py.setStderr({batched:s=>post('out',{t:s,err:1})});
      py.globals.set('js_input',ask);
      py.runPython("import builtins,os\nos.environ['MPLBACKEND']='AGG'\nbuiltins.input=lambda p='': js_input(str(p))");
      await py.loadPackage('micropip');mp=py.pyimport('micropip');post('ready');
      for(const p of d.pkgs){try{await mp.install(p)}catch(e){}}
      post('ready',{full:1});
    }else if(d.type=='run'){
      dest='o';let ok=true;
      for(const[n,c]of Object.entries(d.files))py.FS.writeFile(n,c);
      py.runPython("import sys\nfor k in [k for k,v in list(sys.modules.items()) if str(getattr(v,'__file__','')).startswith('/home/pyodide')]: sys.modules.pop(k,None)");
      const src=d.files[d.name],g=py.globals.get('dict')();g.set('__name__','__main__');
      try{await py.loadPackagesFromImports(src);await py.runPythonAsync(src,{globals:g,filename:d.name})}
      catch(e){ok=false;const m=String(e.message);post('out',{t:clean(m,d.name),err:1});const x=m.match(/No module named '(\w+)/);if(x)post('hint',{pkg:x[1]})}
      try{const r=py.runPython(PLOT).toJs();if(r.length)post('plots',{imgs:r})}catch(e){}
      post('done',{ok});
    }else if(d.type=='pip'){
      dest='t';let list=d.pkgs;
      if(d.sub=='install'){for(const n of d.names){post('out',{t:'Installing '+n+'…'});await mp.install(n);const b=n.split(/[=<>~!\[]/)[0];if(!list.includes(n))list=[...list.filter(x=>x.split(/[=<>~!\[]/)[0]!=b),n]}}
      else if(d.sub=='uninstall'){for(const n of d.names){mp.uninstall(n);list=list.filter(x=>x.split(/[=<>~!\[]/)[0]!=n)}}
      else if(d.sub=='list'||d.sub=='freeze')py.runPython("import micropip\nfor k,v in micropip.list().items(): print(k,v.version)");
      else post('out',{t:'Supported: install, uninstall, list',err:1});
      post('pkgs',{list});post('done',{ok:true});
    }
  }catch(e){if(d.type=='init')post('fail');else post('out',{t:String(e.message||e).split('\n').slice(-2).join('\n')+(navigator.onLine?'':'\n(You are offline — only cached packages can install.)'),err:1});if(d.type!='init')post('done',{ok:false})}
};
