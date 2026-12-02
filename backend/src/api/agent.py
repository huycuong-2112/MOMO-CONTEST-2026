from typing import Annotated

from fastapi import APIRouter, Header, Request
from fastapi.concurrency import run_in_threadpool

from ..ai.agent import Agent
from ..ai.providers.base import ProviderError
from ..ai.providers.groq import AUDIO_TYPES
from ..errors import AppError
from ..schemas.api import AgentChat, AgentMessageIn, AgentMessageOut, AgentSplitIn, AgentSplitOut, TranscriptOut
from ..services import agent_chats, assistant
from .deps import AgentDep, CurrentAccount, Db

router = APIRouter(prefix="/agent", tags=["Agent"])
MAX_AUDIO = 2_000_000  # dư cho 30 giây ghi bằng trình duyệt


@router.post("/split", response_model_exclude_none=True)
def split(body: AgentSplitIn, db: Db, agent: AgentDep, account: CurrentAccount) -> AgentSplitOut:
    return assistant.draft_split(db, agent, account, body)


@router.post("/messages", response_model_exclude_none=True)
def message(body: AgentMessageIn, db: Db, agent: AgentDep, account: CurrentAccount,
            x_ai_data_consent: Annotated[str, Header()] = "") -> AgentMessageOut:
    # Đồng ý gửi câu chữ không bao gồm gửi dữ liệu ví. Thiếu đồng ý này thì AI chỉ phân loại câu như trước.
    use_tools = x_ai_data_consent == agent.provider.name and hasattr(agent.provider, "chat")
    return assistant.answer(db, agent, account, body, use_tools)


@router.get("/chat")
def get_chat(db: Db, account: CurrentAccount) -> AgentChat:
    return agent_chats.load(db, account)


@router.put("/chat", status_code=204)
def save_chat(body: AgentChat, db: Db, account: CurrentAccount) -> None:
    agent_chats.save(db, account, body)


@router.post("/transcriptions")
async def transcribe(request: Request, _: CurrentAccount, x_ai_voice_consent: Annotated[str, Header()] = "") -> TranscriptOut:
    """Nhận đoạn ghi âm trong thân request. Không lưu đoạn ghi âm hay nội dung nghe được."""
    agent: Agent = request.app.state.agent
    # Kiểm tra trước khi đọc đoạn ghi âm. Đồng ý gửi chữ không bao gồm giọng nói.
    if not hasattr(agent.provider, "transcribe"):
        raise AppError(409, "VOICE_UNAVAILABLE", "Backend chưa bật Groq nên chưa dùng được mic này.")
    if x_ai_voice_consent != agent.provider.name:
        raise AppError(403, "VOICE_CONSENT_REQUIRED", "Bạn cần đồng ý trước khi gửi giọng nói.")
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type not in AUDIO_TYPES:
        raise AppError(415, "AUDIO_UNSUPPORTED", "Định dạng ghi âm này chưa được hỗ trợ.")
    audio = bytearray()
    async for chunk in request.stream():
        audio += chunk
        if len(audio) > MAX_AUDIO:
            raise AppError(413, "AUDIO_TOO_LARGE", "Đoạn ghi âm quá dài. Hãy nói ngắn hơn 30 giây.")
    if not audio:
        raise AppError(422, "NO_SPEECH", "Không có âm thanh. Kiểm tra mic rồi thử lại.")
    try:
        text = await run_in_threadpool(agent.transcribe, bytes(audio), content_type)
    except ProviderError as error:
        busy = str(error) == "HTTP 429"
        raise AppError(503, "VOICE_FAILED", "Groq đang hết lượt. Đợi một lúc hoặc nhập bằng tay." if busy
                       else "Groq chưa chuyển được giọng nói thành chữ. Thử lại hoặc nhập bằng tay.") from None
    if not text:
        raise AppError(422, "NO_SPEECH", "Không nghe rõ. Hãy nói to, gần mic hơn rồi thử lại.")
    return TranscriptOut(text=text[:1000])
