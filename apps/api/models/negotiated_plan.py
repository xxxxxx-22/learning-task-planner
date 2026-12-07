"""Course-project extension: explicit proposals and one authoritative active plan."""
import uuid
from datetime import datetime
from sqlalchemy import String, Integer, ForeignKey, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column
from models.compat import CompatUUID, CompatJSONB
from database import Base


class NegotiatedPlan(Base):
    __tablename__ = 'negotiated_plans'
    course_id: Mapped[uuid.UUID] = mapped_column(CompatUUID, ForeignKey('courses.id', ondelete='CASCADE'), primary_key=True)
    version: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[dict | None] = mapped_column(CompatJSONB, nullable=True)


class PlanProposal(Base):
    __tablename__ = 'plan_proposals'
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id: Mapped[uuid.UUID] = mapped_column(CompatUUID, ForeignKey('courses.id', ondelete='CASCADE'), index=True)
    base_version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default='proposed')
    payload: Mapped[dict] = mapped_column(CompatJSONB)
    assessment: Mapped[dict] = mapped_column(CompatJSONB)
    accepted_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PlanningRound(Base):
    """Append-only clarification snapshots; never an active plan."""
    __tablename__ = 'planning_rounds'
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id: Mapped[uuid.UUID] = mapped_column(CompatUUID, ForeignKey('courses.id', ondelete='CASCADE'), index=True)
    base_version: Mapped[int] = mapped_column(Integer)
    payload: Mapped[dict] = mapped_column(CompatJSONB)
    assessment: Mapped[dict] = mapped_column(CompatJSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DiagnosticAttempt(Base):
    __tablename__ = 'diagnostic_attempts'
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id: Mapped[uuid.UUID] = mapped_column(CompatUUID, ForeignKey('courses.id', ondelete='CASCADE'), index=True)
    payload: Mapped[dict] = mapped_column(CompatJSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DiagnosticReview(Base):
    __tablename__ = 'diagnostic_reviews'
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    attempt_id: Mapped[str] = mapped_column(String(36), ForeignKey('diagnostic_attempts.id', ondelete='CASCADE'), index=True)
    payload: Mapped[dict] = mapped_column(CompatJSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LearningLog(Base):
    __tablename__ = 'learning_logs'
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id: Mapped[uuid.UUID] = mapped_column(CompatUUID, ForeignKey('courses.id', ondelete='CASCADE'), index=True)
    payload: Mapped[dict] = mapped_column(CompatJSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CheckSchedule(Base):
    __tablename__ = 'planning_check_schedules'
    course_id: Mapped[uuid.UUID] = mapped_column(CompatUUID, ForeignKey('courses.id', ondelete='CASCADE'), primary_key=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    payload: Mapped[dict] = mapped_column(CompatJSONB)
