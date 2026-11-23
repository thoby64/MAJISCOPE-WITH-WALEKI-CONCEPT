from datetime import datetime, timezone

import pytest
from fastapi import HTTPException

from app.api.reports import list_reports, report_map_markers, report_map_overview
from app.models import Report, Utility
from app.models.business import ReportStatusEnum
from app.security.dependencies import CurrentUser


@pytest.mark.asyncio
async def test_map_markers_use_bounds_without_changing_scoped_summary(db):
    utility = Utility(name="Map utility")
    other = Utility(name="Other utility")
    db.add_all([utility, other])
    db.flush()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    for tracking, owner, latitude, longitude in (
        ("HERE", utility, -6.8, 39.28),
        ("FAR", utility, -3.2, 36.6),
        ("NO-GPS", utility, 0, 0),
        ("OTHER", other, -6.8, 39.28),
    ):
        db.add(Report(
            tracking_id=tracking, utility_id=owner.id, latitude=latitude, longitude=longitude,
            description="Leak", reporter_name="Anonymous", reporter_phone="private",
            leakage_type="unknown", sla_deadline=now,
        ))
    db.flush()
    db.query(Report).filter_by(tracking_id="HERE").one().status = ReportStatusEnum.APPROVED
    db.query(Report).filter_by(tracking_id="FAR").one().status = ReportStatusEnum.CLOSED
    db.query(Report).filter_by(tracking_id="OTHER").one().status = ReportStatusEnum.APPROVED
    db.commit()
    manager = CurrentUser(id="manager", email="manager@example.test", user_type="utility_manager", utility_id=utility.id)
    admin = CurrentUser(id="admin", email="admin@example.test", user_type="user")
    bounds = dict(south=-7, west=39, north=-6, east=40)

    overview = await report_map_overview(skip=0, limit=10, current_user=manager, db=db)
    assert overview.total == 3
    assert {item.tracking_id for item in overview.items} == {"HERE", "FAR", "NO-GPS"}
    assert "reporter_phone" not in overview.items[0].model_dump()

    local = await report_map_markers(**bounds, current_user=manager, db=db)
    assert [item.tracking_id for item in local.items] == ["HERE"]
    assert not local.truncated

    all_local = await report_map_markers(**bounds, current_user=admin, db=db)
    assert {item.tracking_id for item in all_local.items} == {"HERE", "OTHER"}
    outside_scope = await report_map_markers(**bounds, utility_id=other.id, current_user=manager, db=db)
    assert outside_scope.items == []

    with pytest.raises(HTTPException) as invalid:
        await report_map_markers(south=-6, west=39, north=-7, east=40, current_user=admin, db=db)
    assert invalid.value.status_code == 422

    resolved = await list_reports(
        dma_id=None, utility_id=utility.id, status_filter="resolved", priority_filter=None,
        report_type_filter=None, search=None, user_id=None, needs_routing=False,
        needs_assignment=False, skip=0, limit=1, has_coordinates=False,
        current_user=admin, db=db,
    )
    assert resolved.total == 2
    assert len(resolved.items) == 1
    assert resolved.items[0].tracking_id in {"HERE", "FAR"}
