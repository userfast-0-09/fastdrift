"""Pack the sampled front/rear linkage poses published by geometry.cpp."""
from pathlib import Path
import sys
rows=[list(map(float,row.split())) for row in sys.stdin]
assert len(rows)==44 and all(len(r)==3 for r in rows)
text=',\n'.join('  '+', '.join(map(str,row)) for row in rows)
(Path(__file__).resolve().parents[1]/'engine/Links.hpp').write_text('#pragma once\nnamespace fd {\ninline constexpr double poses[]={\n'+text+'\n};\n}\n')
