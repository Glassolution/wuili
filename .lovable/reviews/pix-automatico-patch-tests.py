"""Format validation only; never applies anything to the project or to Cloud."""
import unittest,json,re,hashlib
from pathlib import Path
ROOT=Path(__file__).parent
class PatchFormat(unittest.TestCase):
 def test_9_main_git_diff_headers_are_separated(self):self.check('pix-automatico-etapa-1.patch')
 def test_9_small_patch_git_diff_headers_are_separated(self):self.check('payments-reconcile-plano-atrasado.patch')
 def check(self,name):
  data=(ROOT/name).read_text();self.assertTrue(data.endswith('\n'));self.assertTrue(data.startswith('diff --git '))
  headers=[m.start() for m in re.finditer('diff --git ',data)];self.assertGreater(len(headers),1)
  for offset in headers[1:]:self.assertEqual(data[offset-1],'\n')
  self.assertNotIn('+diff --git ',data);self.assertNotIn('}--- a/',data)
 def test_manifest_hashes_match(self):
  m=json.loads((ROOT/'pix-automatico-manifest.json').read_text())
  for name,expected in m['checksums'].items():self.assertEqual(hashlib.sha256((ROOT/name).read_bytes()).hexdigest(),expected)
if __name__=='__main__':unittest.main(verbosity=2)
