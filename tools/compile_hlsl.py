"""Portable compute path validation with libshaderc, no compiler downloads."""
from pathlib import Path
import ctypes as c,sys
dir=Path(__file__).resolve().parents[1]/'engine'
source=(dir/'Transport.hlsl').read_text().replace('#include "Finish.hlsli"',(dir/'Finish.hlsli').read_text()).replace('#include "Indirect.hlsli"',(dir/'Indirect.hlsli').read_text()).encode()
if '--gi' in sys.argv:
 source=b'#define FD_GI 1\n'+source
 sys.argv.remove('--gi')
lib=c.CDLL('libshaderc.so.1')
P=c.c_void_p
Z=c.c_size_t
I=c.c_int
S=c.c_char_p
def use(fn,ret,*args):
 f=getattr(lib,'shaderc_'+fn); f.restype=ret; f.argtypes=args;return f
compiler=use('compiler_initialize',P)()
options=use('compile_options_initialize',P)()
use('compile_options_set_source_language',None,P,I)(options,1)
use('compile_options_set_auto_bind_uniforms',None,P,c.c_bool)(options,True)
result=use('compile_into_spv',P,P,S,Z,I,S,S,P)(compiler,source,len(source),2,b'Transport.hlsl',b'main',options)
if use('result_get_compilation_status',I,P)(result):
 raise SystemExit(use('result_get_error_message',S,P)(result).decode())
length=use('result_get_length',Z,P)(result)
spv=c.string_at(use('result_get_bytes',P,P)(result),length)
assert spv[:4]==bytes.fromhex('03022307')
if len(sys.argv)>1:Path(sys.argv[1]).write_bytes(spv)
print('Transport.hlsl → SPIR-V',length,'bytes')
use('result_release',None,P)(result)
use('compile_options_release',None,P)(options)
use('compiler_release',None,P)(compiler)
