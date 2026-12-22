# 用法（在暫存資料夾執行）：nv_vox.py Right|Left → nv_run.py Right|Left（逐句執行 nv_trace.py，列出失敗的路標）→ nv_check.py Right|Left（列出各高度兩旁的構造）→ nv_out.py
import ast,os
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'nv_trace.py')).read(); G={'__name__':'t'}
for n in ast.parse(src).body:
    try: exec(compile(ast.Module([n],[]),'nv_trace.py','exec'),G)
    except Exception as e: print('!!',n.lineno,type(e).__name__,e,'|',ast.get_source_segment(src,n)[:70])
