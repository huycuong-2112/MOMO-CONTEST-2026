"""Không test nào gọi Groq thật. Key và âm thanh đều là giả."""
import logging

import httpx
import pytest
from conftest import open_phones
from test_groq import KEY, provider

from src.ai.providers.groq import AUDIO_URL
from src.ai.providers.rules import RulesProvider

AUDIO = b"am-thanh-gia"


def speak(phone, audio=AUDIO, consent="groq", content_type="audio/webm;codecs=opus"):
    return phone.call("POST", "/agent/transcriptions", content=audio,
                      headers={"X-AI-Voice-Consent": consent, "Content-Type": content_type})


def heard(*segments):
    return httpx.Response(200, json={"text": "x", "segments": [{"text": text, "no_speech_prob": silent} for text, silent in segments]})


def make(make_client, response):
    seen = []

    def handle(request):
        seen.append((str(request.url), request.headers["authorization"], request.read()))
        if isinstance(response, Exception):
            raise response
        return response

    return open_phones(make_client(provider(handle)))[0], seen


def test_audio_becomes_text_and_nothing_is_stored(make_client, settings):
    owner, seen = make(make_client, heard((" Chuyển tiền", 0.1), (" cho Lan.", 0.2)))
    assert speak(owner).json() == {"text": "Chuyển tiền cho Lan."}
    url, authorization, body = seen[0]
    assert (url, authorization) == (AUDIO_URL, f"Bearer {KEY}")
    for part in (AUDIO, b"whisper-large-v3-turbo", b'name="language"\r\n\r\nvi', b"audio/webm"):
        assert part in body
    assert owner.session.encode() not in body and b"Mai" not in body and b"1250000" not in body
    stored = b"".join(path.read_bytes() for path in settings.db_path.parent.glob("*"))
    assert AUDIO not in stored and "cho Lan.".encode() not in stored


@pytest.mark.parametrize("consent", ["", "external", "yes"])
def test_text_consent_does_not_cover_voice(make_client, consent):
    owner, seen = make(make_client, heard(("x", 0)))
    response = owner.call("POST", "/agent/transcriptions", content=AUDIO, headers={
        "X-AI-Consent": "groq", "X-AI-Voice-Consent": consent, "Content-Type": "audio/webm"})
    assert (response.json()["code"], seen) == ("VOICE_CONSENT_REQUIRED", [])


@pytest.mark.parametrize(("options", "code"), [
    ({"audio": b""}, "NO_SPEECH"), ({"audio": b"x" * 2_000_001}, "AUDIO_TOO_LARGE"),
    ({"content_type": "text/plain"}, "AUDIO_UNSUPPORTED"),
], ids=["rỗng", "quá dài", "sai loại"])
def test_bad_audio_is_never_sent(make_client, options, code):
    owner, seen = make(make_client, heard(("x", 0)))
    assert (speak(owner, **options).json()["code"], seen) == (code, [])


def test_silence_is_not_turned_into_a_made_up_sentence(make_client):
    owner, _ = make(make_client, heard(("Cảm ơn các bạn đã theo dõi", 0.9)))
    assert speak(owner).json()["code"] == "NO_SPEECH"


@pytest.mark.parametrize("response", [
    httpx.Response(401, text="bí mật"), httpx.Response(429), httpx.Response(200, json={}), httpx.ConnectError("bí mật"),
], ids=["sai key", "hết lượt", "thiếu trường", "mất mạng"])
def test_groq_errors_are_safe_and_clear(make_client, caplog, response):
    owner, _ = make(make_client, response)
    with caplog.at_level(logging.DEBUG):
        result = speak(owner)
    assert (result.status_code, result.json()["code"]) == (503, "VOICE_FAILED")
    for secret in ("bí mật", KEY):
        assert secret not in caplog.text and secret not in result.text
    assert "transcribe" in caplog.text


def test_voice_needs_groq_and_a_phone_token(client, owner):
    assert isinstance(client.app.state.agent.provider, RulesProvider)
    assert speak(owner).json()["code"] == "VOICE_UNAVAILABLE"
    assert speak(owner.control).status_code == 401


# ---- Đoạn chat với Agent
def test_agent_chat_is_kept_per_person_and_removed_with_them(client, owner, payer, settings):
    turns = [{"text": "Chào", "answer": {"kind": "other", "reply": "Bí mật", "provider": "groq"}}]
    assert owner.get("/agent/chat").json() == {"turns": []}
    assert owner.call("PUT", "/agent/chat", json={"turns": turns}).status_code == 204
    assert owner.open("Mai").get("/agent/chat").json() == {"turns": turns}  # mở lại máy vẫn còn
    assert payer.get("/agent/chat").json() == open_phones(client)[0].get("/agent/chat").json() == {"turns": []}
    assert owner.control.get("/agent/chat").status_code == 401
    assert owner.call("PUT", "/agent/chat", json={"turns": []}).status_code == 204
    assert owner.get("/agent/chat").json() == {"turns": []}
    owner.call("PUT", "/agent/chat", json={"turns": turns})
    owner.control.call("DELETE", "/demo/session")
    assert "Bí mật".encode() not in b"".join(str(row).encode() for row in _rows(settings))


def _rows(settings):
    import sqlite3

    with sqlite3.connect(settings.db_path) as conn:
        return conn.execute("SELECT * FROM agent_chats").fetchall() + conn.execute("SELECT * FROM audit_log").fetchall()


def test_agent_chat_size_is_limited(owner):
    assert owner.call("PUT", "/agent/chat", json={"turns": [{}] * 41}).json()["code"] == "VALIDATION_ERROR"
    assert owner.call("PUT", "/agent/chat", json={"turns": [{"text": "x" * 300_001}]}).json()["code"] == "CHAT_TOO_LARGE"
    assert owner.get("/agent/chat").json() == {"turns": []}


def test_made_up_video_outros_are_dropped():
    """Bản turbo từng trả câu này cho một đoạn chỉ có tiếng bíp."""
    from src.ai.providers.groq import _MADE_UP
    assert _MADE_UP.search("Hãy subscribe cho kênh Ghiền Mì Gõ Để không bỏ lỡ những video hấp dẫn")
    assert not _MADE_UP.search("Chuyển 200 nghìn cho Lan theo QR")
