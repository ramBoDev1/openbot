import importlib.util
import pathlib
import subprocess
import json
import unittest
module=pathlib.Path(__file__).resolve().parents[1]/"office"
spec=importlib.util.spec_from_file_location("broker",module/"broker.py")
broker=importlib.util.module_from_spec(spec)
spec.loader.exec_module(broker)
class BrokerTests(unittest.TestCase):
    def test_target(self):
        self.assertEqual(broker.endpoint("http://localhost:4000/v1"),4000)
        for target in ["http://example.org","https://localhost","http://localhost/v2","http://a@localhost","http://localhost?x=1"]:
            with self.assertRaises(ValueError): broker.endpoint(target)
    def test_no_ticket(self):
        request={"id":1,"method":"session/prompt","params":{"sessionId":"test","prompt":[{"type":"text","text":"Synthetic arbitrary input"}]}}
        output=subprocess.check_output(["python3","-I",str(module/"acp.py")],input=json.dumps(request).encode()+b"\n")
        self.assertEqual(json.loads(output)["error"]["code"],-32000)
if __name__=="__main__":unittest.main()
