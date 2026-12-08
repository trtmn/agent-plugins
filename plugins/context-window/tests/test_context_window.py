"""Tests for scripts/context_window.py.

Run: python3 tests/test_context_window.py
"""
import json
import os
import shlex
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE.parent / "skills" / "context-window" / "scripts" / "context_window.py"

# Real `ollama show <model>` output shape (right-padded two-column table).
OLLAMA_SHOW_WITH_NUM_CTX = """  Model
    architecture        llama
    parameters          8.0B
    context length      131072
    embedding length    4096
    quantization        Q4_K_M

  Parameters
    num_ctx             8192
    temperature         0.8
"""

OLLAMA_SHOW_WITHOUT_NUM_CTX = """  Model
    architecture        gemma4_unified
    parameters          12.4B
    context length      262144
    embedding length    3840

  Parameters
    temperature         1
    top_k               64
"""

# A model file can carry arbitrary License text. A lookalike line there must
# not be mistaken for the model's real window.
OLLAMA_SHOW_LICENSE_LOOKALIKE = """  Model
    architecture        llama
    context length      4096
    embedding length    2048

  License
    Copyright 2024
    context length      999999
    num_ctx             999999
"""

OLLAMA_SHOW_LICENSE_ONLY = """  Model
    architecture        llama

  License
    context length      999999
"""


class ContextWindowCLITest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.settings = self.dir / "settings.json"

    def tearDown(self):
        self.tmp.cleanup()

    # -- helpers ---------------------------------------------------------
    def run_cli(self, *args, expect=0):
        proc = subprocess.run(
            [sys.executable, str(SCRIPT), *args],
            capture_output=True,
            text=True,
        )
        self.assertEqual(
            proc.returncode,
            expect,
            msg=f"args={args}\nstdout={proc.stdout}\nstderr={proc.stderr}",
        )
        return proc

    def run_json(self, *args, expect=0):
        proc = self.run_cli(*args, "--json", expect=expect)
        return json.loads(proc.stdout)

    def read(self):
        return json.loads(self.settings.read_text())

    def write(self, data):
        self.settings.write_text(json.dumps(data, indent=2) + "\n")

    def set_cmd(self, *extra):
        return [
            "set",
            "--model", "llama3.3:70b",
            "--tokens", "131072",
            "--settings", str(self.settings),
            *extra,
        ]

    def fake_ollama(self, output: str, code: int = 0) -> Path:
        """An `ollama` stand-in that prints a fixed `show` response."""
        out_file = self.dir / "ollama-show.out"
        out_file.write_text(output)
        binary = self.dir / "ollama"
        binary.write_text(
            "#!/bin/sh\n"
            f"cat {shlex.quote(str(out_file))}\n"
            f"exit {code}\n"
        )
        binary.chmod(0o755)
        return binary

    def fake_ollama_failing(self, message: str) -> Path:
        binary = self.dir / "ollama"
        binary.write_text(
            "#!/bin/sh\n"
            f"echo {shlex.quote(message)} >&2\n"
            "exit 1\n"
        )
        binary.chmod(0o755)
        return binary

    def fake_ollama_bytes(self, payload: bytes, code: int = 0) -> Path:
        out_file = self.dir / "ollama-show.bytes"
        out_file.write_bytes(payload)
        binary = self.dir / "ollama"
        binary.write_text(
            "#!/bin/sh\n"
            f"cat {shlex.quote(str(out_file))}\n"
            f"exit {code}\n"
        )
        binary.chmod(0o755)
        return binary

    # -- set -------------------------------------------------------------
    def test_creates_file_with_string_value(self):
        out = self.run_json(*self.set_cmd())
        self.assertTrue(out["changed"])
        self.assertEqual(out["settings_path"], str(self.settings))
        data = self.read()
        self.assertEqual(
            data["env"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"], "131072"
        )
        # Claude Code validates env values as strings; an int here is rejected.
        self.assertIsInstance(data["env"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"], str)

    def test_preserves_unrelated_keys(self):
        self.write(
            {
                "model": "llama3.3:70b",
                "permissions": {"allow": ["Bash(ls:*)"]},
                "env": {"FOO": "bar", "CLAUDE_CODE_MAX_CONTEXT_TOKENS": "200000"},
            }
        )
        self.run_json(*self.set_cmd())
        data = self.read()
        self.assertEqual(data["model"], "llama3.3:70b")
        self.assertEqual(data["permissions"], {"allow": ["Bash(ls:*)"]})
        self.assertEqual(data["env"]["FOO"], "bar")
        self.assertEqual(data["env"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"], "131072")

    def test_idempotent(self):
        first = self.run_json(*self.set_cmd())
        self.assertTrue(first["changed"])
        second = self.run_json(*self.set_cmd())
        self.assertFalse(second["changed"])
        self.assertEqual(
            self.read()["env"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"], "131072"
        )

    def test_rejects_non_integer_tokens(self):
        proc = self.run_cli(
            "set", "--model", "x", "--tokens", "128k",
            "--settings", str(self.settings), expect=2,
        )
        self.assertIn("integer", proc.stderr.lower())
        self.assertFalse(self.settings.exists())

    def test_rejects_zero_and_negative(self):
        for bad in ("0", "-5"):
            proc = self.run_cli(
                "set", "--model", "x", "--tokens", bad,
                "--settings", str(self.settings), expect=2,
            )
            self.assertIn("positive", proc.stderr.lower())

    def test_refuses_to_clobber_invalid_json(self):
        self.settings.write_text("{not json")
        proc = self.run_cli(*self.set_cmd(), expect=3)
        self.assertIn("not valid json", proc.stderr.lower())
        self.assertEqual(self.settings.read_text(), "{not json")

    def test_dry_run_writes_nothing(self):
        out = self.run_json(*self.set_cmd("--dry-run"))
        self.assertTrue(out["changed"])
        self.assertFalse(self.settings.exists())

    # -- unset -----------------------------------------------------------
    def test_unset_removes_only_our_key(self):
        self.write({"env": {"FOO": "bar", "CLAUDE_CODE_MAX_CONTEXT_TOKENS": "131072"}})
        self.run_json(
            "unset", "--model", "x", "--settings", str(self.settings)
        )
        self.assertEqual(self.read()["env"], {"FOO": "bar"})

    def test_unset_missing_file_is_ok(self):
        out = self.run_json(
            "unset", "--model", "x", "--settings", str(self.settings)
        )
        self.assertFalse(out["changed"])

    # -- companion knobs -------------------------------------------------
    def test_autocompact_accepts_k_suffix(self):
        self.run_json(*self.set_cmd("--autocompact", "200k"))
        self.assertEqual(
            self.read()["env"]["CLAUDE_CODE_AUTO_COMPACT_WINDOW"], "200000"
        )

    def test_autocompact_rejects_below_minimum(self):
        proc = self.run_cli(*self.set_cmd("--autocompact", "50k"), expect=2)
        self.assertIn("100000", proc.stderr)

    def test_autocompact_auto_removes_key(self):
        self.run_json(*self.set_cmd("--autocompact", "200k"))
        self.run_json(*self.set_cmd("--autocompact", "auto"))
        self.assertNotIn(
            "CLAUDE_CODE_AUTO_COMPACT_WINDOW", self.read()["env"]
        )

    def test_disable_1m_flag(self):
        self.run_json(*self.set_cmd("--disable-1m"))
        self.assertEqual(
            self.read()["env"]["CLAUDE_CODE_DISABLE_1M_CONTEXT"], "1"
        )

    def test_flags_absent_by_default(self):
        self.run_json(*self.set_cmd())
        env = self.read()["env"]
        self.assertNotIn("CLAUDE_CODE_DISABLE_1M_CONTEXT", env)
        self.assertNotIn("DISABLE_COMPACT", env)

    # -- warnings --------------------------------------------------------
    def test_warns_on_1m_suffix_below_1m(self):
        out = self.run_json(
            "set", "--model", "foo[1m]", "--tokens", "131072",
            "--settings", str(self.settings),
        )
        joined = " ".join(out["warnings"]).lower()
        self.assertIn("disable_1m_context", joined)

    def test_no_1m_warning_when_flag_given(self):
        out = self.run_json(
            "set", "--model", "foo[1m]", "--tokens", "131072",
            "--settings", str(self.settings), "--disable-1m",
        )
        joined = " ".join(out["warnings"]).lower()
        self.assertNotIn("unless", joined)

    def test_warns_for_claude_prefixed_ids(self):
        out = self.run_json(
            "set", "--model", "claude-3-5-sonnet", "--tokens", "200000",
            "--settings", str(self.settings),
        )
        joined = " ".join(out["warnings"]).lower()
        self.assertIn("disable_compact", joined)

    def test_already_set_message(self):
        self.run_json(*self.set_cmd())
        proc = self.run_cli(*self.set_cmd())
        self.assertIn("already", proc.stdout.lower())

    # -- show ------------------------------------------------------------
    def test_show_reports_values(self):
        self.run_json(*self.set_cmd())
        out = self.run_json(
            "show", "--settings", str(self.settings)
        )
        self.assertEqual(
            out["values"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"], "131072"
        )

    def test_show_missing_file(self):
        out = self.run_json("show", "--settings", str(self.settings))
        self.assertFalse(out["exists"])
        self.assertIsNone(out["values"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"])

    # -- backups ---------------------------------------------------------
    def test_backup_holds_previous_content(self):
        self.write({"env": {"CLAUDE_CODE_MAX_CONTEXT_TOKENS": "200000"}})
        self.run_json(*self.set_cmd())
        backup = Path(str(self.settings) + ".bak")
        self.assertTrue(backup.exists())
        self.assertEqual(
            json.loads(backup.read_text())["env"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"],
            "200000",
        )


    # -- Ollama auto-detection -------------------------------------------
    def test_detect_prefers_num_ctx_over_context_length(self):
        fake = self.fake_ollama(OLLAMA_SHOW_WITH_NUM_CTX)
        out = self.run_json(
            "detect", "--model", "llama3.3:70b", "--ollama-bin", str(fake)
        )
        # num_ctx is what Ollama actually serves at runtime, so it wins.
        self.assertEqual(out["tokens"], 8192)
        self.assertEqual(out["source"], "num_ctx")
        self.assertEqual(out["num_ctx"], 8192)
        self.assertEqual(out["context_length"], 131072)

    def test_detect_falls_back_to_context_length(self):
        fake = self.fake_ollama(OLLAMA_SHOW_WITHOUT_NUM_CTX)
        out = self.run_json(
            "detect", "--model", "gemma4:12b", "--ollama-bin", str(fake)
        )
        self.assertEqual(out["tokens"], 262144)
        self.assertEqual(out["source"], "context length")
        self.assertIsNone(out["num_ctx"])

    def test_detect_missing_binary_mentions_tokens(self):
        proc = self.run_cli(
            "detect", "--model", "x",
            "--ollama-bin", str(self.dir / "nope"), expect=2,
        )
        self.assertIn("ollama", proc.stderr.lower())
        self.assertIn("--tokens", proc.stderr)

    def test_detect_ollama_failure_surfaces_stderr(self):
        fake = self.fake_ollama_failing("Error: model 'x' not found")
        proc = self.run_cli(
            "detect", "--model", "x", "--ollama-bin", str(fake), expect=2
        )
        self.assertIn("not found", proc.stderr)
        self.assertIn("--tokens", proc.stderr)

    def test_detect_unparseable_output_errors(self):
        fake = self.fake_ollama("  Model\n    architecture   llama\n")
        proc = self.run_cli(
            "detect", "--model", "x", "--ollama-bin", str(fake), expect=2
        )
        self.assertIn("could not find", proc.stderr.lower())

    def test_detect_requires_model(self):
        proc = self.run_cli("detect", expect=2)
        self.assertIn("model", proc.stderr.lower())

    def test_set_without_tokens_auto_detects(self):
        fake = self.fake_ollama(OLLAMA_SHOW_WITH_NUM_CTX)
        out = self.run_json(
            "set", "--model", "llama3.3:70b",
            "--settings", str(self.settings), "--ollama-bin", str(fake),
        )
        self.assertTrue(out["changed"])
        self.assertEqual(out["tokens_source"], "ollama:num_ctx")
        self.assertEqual(
            self.read()["env"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"], "8192"
        )

    def test_set_explicit_tokens_skips_detection(self):
        # A binary that fails if invoked proves --tokens short-circuits detection.
        fake = self.fake_ollama_failing("should not be called")
        out = self.run_json(
            "set", "--model", "llama3.3:70b", "--tokens", "131072",
            "--settings", str(self.settings), "--ollama-bin", str(fake),
        )
        self.assertEqual(out["tokens_source"], "explicit")
        self.assertEqual(
            self.read()["env"]["CLAUDE_CODE_MAX_CONTEXT_TOKENS"], "131072"
        )

    def test_detect_ignores_license_block_lookalikes(self):
        fake = self.fake_ollama(OLLAMA_SHOW_LICENSE_LOOKALIKE)
        out = self.run_json(
            "detect", "--model", "x", "--ollama-bin", str(fake)
        )
        # 4096 comes from the Model section; License text is not authoritative.
        self.assertEqual(out["tokens"], 4096)
        self.assertIsNone(out["num_ctx"])

    def test_detect_ignores_window_that_exists_only_in_license(self):
        fake = self.fake_ollama(OLLAMA_SHOW_LICENSE_ONLY)
        proc = self.run_cli(
            "detect", "--model", "x", "--ollama-bin", str(fake), expect=2
        )
        self.assertIn("could not find", proc.stderr.lower())

    def test_detect_rejects_directory_as_binary(self):
        proc = self.run_cli(
            "detect", "--model", "x", "--ollama-bin", str(self.dir), expect=2
        )
        self.assertIn("--tokens", proc.stderr)
        self.assertNotIn("traceback", proc.stderr.lower())

    def test_detect_rejects_flag_like_model(self):
        fake = self.fake_ollama(OLLAMA_SHOW_WITH_NUM_CTX)
        proc = self.run_cli(
            "detect", "--model=-x", "--ollama-bin", str(fake), expect=2
        )
        self.assertIn("model", proc.stderr.lower())

    def test_detect_survives_invalid_utf8(self):
        payload = (
            b"\xff\xfe\n  Model\n"
            b"    architecture        llama\n"
            b"    context length      4096\n"
        )
        fake = self.fake_ollama_bytes(payload)
        out = self.run_json(
            "detect", "--model", "x", "--ollama-bin", str(fake)
        )
        self.assertEqual(out["tokens"], 4096)

    def test_set_auto_detect_failure_writes_nothing(self):
        proc = self.run_cli(
            "set", "--model", "llama3.3:70b",
            "--settings", str(self.settings),
            "--ollama-bin", str(self.dir / "nope"),
            expect=2,
        )
        self.assertIn("--tokens", proc.stderr)
        self.assertFalse(self.settings.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
