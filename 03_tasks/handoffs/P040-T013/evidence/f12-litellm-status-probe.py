import json, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BODY = {"id":"chatcmpl-probe","object":"chat.completion","created":1700000000,"model":"glm-5.3",
 "choices":[{"index":0,"message":{"role":"assistant","content":'{"answer":"yes"}'},"finish_reason":"stop"}],
 "usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}

class H(BaseHTTPRequestHandler):
    def do_POST(self):
        n=int(self.headers.get("Content-Length","0")); self.rfile.read(n)
        data=json.dumps(BODY).encode()
        self.send_response(201)  # deliberately NOT 200: if runner reports 201, it reads the real status
        self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(data))); self.end_headers()
        self.wfile.write(data)
    def log_message(self,*a): pass

srv=ThreadingHTTPServer(("127.0.0.1",0),H); port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
import os
os.environ["LITELLM_LOCAL_MODEL_COST_MAP"]="true"
import litellm
resp=litellm.completion(model="zai/glm-5.3",messages=[{"role":"user","content":"Answer with JSON."}],api_base=f"http://127.0.0.1:{port}",api_key="sk-fake-probe",num_retries=0)
print("type:",type(resp))
print("status_code attr:",getattr(resp,"status_code", "<ABSENT>"))
print("response attr:",getattr(resp,"response", "<ABSENT>"))
hp=getattr(resp,"_hidden_params",None)
print("hidden_params keys:",sorted(hp.keys()) if isinstance(hp,dict) else hp)
try:
    d=resp.model_dump()
    print("model_dump keys:",sorted(d.keys()))
    print("model_dump status-ish:",{k:d[k] for k in d if "status" in k.lower() or "code" in k.lower()})
except Exception as e:
    print("model_dump failed:",e)
srv.shutdown()
