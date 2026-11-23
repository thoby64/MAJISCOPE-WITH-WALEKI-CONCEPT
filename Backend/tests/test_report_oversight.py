from datetime import datetime, timedelta

import pytest
from fastapi import HTTPException

from app.api.reports import get_utility_oversight
from app.models import DMA, Report, Team, Utility
from app.models.business import ReportStatusEnum
from app.security.dependencies import CurrentUser


@pytest.mark.asyncio
async def test_utility_oversight_counts_scoped_queues_and_finds_oldest(db):
    utility = Utility(name="Oversight utility")
    other = Utility(name="Other oversight utility")
    db.add_all([utility, other])
    db.flush()
    dma = DMA(name="Service area", utility_id=utility.id)
    db.add(dma)
    db.flush()
    team = Team(name="Repair team", dma_id=dma.id)
    db.add(team)
    db.flush()
    now = datetime(2026, 11, 23, 8)

    for tracking, utility_id, dma_id, team_id, status, age in (
        ("ROUTE-OLDER", utility.id, None, None, ReportStatusEnum.NEW, 5),
        ("ROUTE-NEWER", utility.id, None, None, ReportStatusEnum.NEW, 2),
        ("ASSIGN", utility.id, dma.id, None, ReportStatusEnum.NEW, 3),
        ("REVIEW", utility.id, dma.id, team.id, ReportStatusEnum.PENDING_APPROVAL, 4),
        ("ASSIGNED", utility.id, dma.id, team.id, ReportStatusEnum.ASSIGNED, 8),
        ("OTHER-UTILITY", other.id, None, None, ReportStatusEnum.NEW, 9),
        ("NO-UTILITY", None, None, None, ReportStatusEnum.NEW, 10),
    ):
        db.add(Report(
            tracking_id=tracking, utility_id=utility_id, dma_id=dma_id, team_id=team_id, status=status,
            description="Reported water leak", reporter_name="Anonymous", reporter_phone="",
            latitude=-6.8, longitude=39.2, leakage_type="unknown",
            created_at=now - timedelta(days=age), sla_deadline=now,
        ))
    db.commit()
    actor = CurrentUser(id="manager", email="manager@example.test", user_type="utility_manager", utility_id=utility.id)
    overview = await get_utility_oversight(current_user=actor, db=db)

    assert overview.dma_routing.total == 2
    assert overview.dma_routing.oldest.tracking_id == "ROUTE-OLDER"
    assert overview.team_assignment.total == 1
    assert overview.team_assignment.oldest.tracking_id == "ASSIGN"
    assert overview.repair_review.total == 1
    assert overview.repair_review.oldest.tracking_id == "REVIEW"

    empty = await get_utility_oversight(current_user=actor.model_copy(update={"utility_id": None}), db=db)
    assert empty.dma_routing.total == 0
    assert empty.dma_routing.oldest is None
    with pytest.raises(HTTPException) as denied:
        await get_utility_oversight(current_user=actor.model_copy(update={"user_type": "dma_manager"}), db=db)
    assert denied.value.status_code == 403
