"""Cảnh báo khi bản build cũ hơn code giao diện."""
import logging
import os

import pytest
from fastapi.testclient import TestClient

from src import main


@pytest.fixture
def dist(tmp_path):
    for name in ("dist/index.html", "src/features/App.tsx", "public/icons/a.svg", "index.html", "package.json"):
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("x")
        os.utime(path, (1_000, 1_000))
    os.utime(tmp_path / "dist/index.html", (2_000, 2_000))
    return tmp_path / "dist"


@pytest.mark.parametrize("changed", ["src/features/App.tsx", "public/icons/a.svg", "index.html", "package.json"])
def test_a_newer_source_file_makes_the_build_stale(dist, changed):
    assert main.frontend_is_stale(dist) is False
    os.utime(dist.parent / changed, (3_000, 3_000))
    assert main.frontend_is_stale(dist) is True


def test_without_a_build_there_is_nothing_to_warn_about(tmp_path):
    assert main.frontend_is_stale(tmp_path / "dist") is False


@pytest.mark.parametrize("stale", [True, False])
def test_the_backend_window_shows_the_warning_only_when_needed(dist, settings, monkeypatch, caplog, stale):
    if stale:
        os.utime(dist.parent / "src/features/App.tsx", (3_000, 3_000))
    monkeypatch.setattr(main, "FRONTEND_DIST", dist)
    with caplog.at_level(logging.WARNING, logger="uvicorn.error"), TestClient(main.create_app(settings)):
        pass
    assert ("GIAO DIỆN CŨ" in caplog.text) is stale
