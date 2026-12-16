"""Compile and link the actual patched Three materials in surfaceless EGL."""
import ctypes as c,json,subprocess,os
from pathlib import Path
os.environ['EGL_PLATFORM']='surfaceless'
os.environ['LIBGL_ALWAYS_SOFTWARE']='1'
root=Path(__file__).resolve().parents[1]
src=json.loads(subprocess.check_output(['node','tests/shaders.mjs'],cwd=root))
P=c.c_void_p
I=c.c_int
S=c.c_char_p
egl=c.CDLL('libEGL.so.1')
gl=c.CDLL('libGLESv2.so.2')
def fn(name,typ,*args):
 f=getattr(egl if name.startswith('egl') else gl,name); f.restype=typ;f.argtypes=args;return f
d=fn('eglGetDisplay',P,P)(None)
assert fn('eglInitialize',I,P,P,P)(d,None,None)
a=(I*5)(0x3033,1,0x3040,0x40,0x3038)
conf=P();n=I()
assert fn('eglChooseConfig',I,P,P,P,I,P)(d,a,c.byref(conf),1,c.byref(n)) and n.value
ctx=fn('eglCreateContext',P,P,P,P,P)(d,conf,None,(I*3)(0x3098,3,0x3038))
assert ctx and fn('eglMakeCurrent',I,P,P,P,P)(d,None,None,ctx)
def check(obj,kind,token):
 value=I();fn('glGet'+kind+'iv',None,I,I,P)(obj,token,c.byref(value))
 if not value.value:
  log=c.create_string_buffer(6000)
  fn('glGet'+kind+'InfoLog',None,I,I,P,P)(obj,len(log),None,log)
  raise RuntimeError(name+stage+log.value.decode()[:1100])
for name,stage,s in src:
 if stage=='vert':program=gl.glCreateProgram()
 shader=gl.glCreateShader(0x8B31 if stage=='vert' else 0x8B30)
 fn('glShaderSource',None,I,I,P,P)(shader,1,c.byref(S(s.encode())),None)
 gl.glCompileShader(shader);check(shader,'Shader',0x8B81)
 gl.glAttachShader(program,shader)
 if stage=='frag':
  gl.glLinkProgram(program);check(program,'Program',0x8B82);print('GLES 3 linked',name)
