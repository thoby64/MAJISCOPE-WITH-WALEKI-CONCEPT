from datetime import datetime

import pytest
from fastapi import HTTPException, Request

from app.api.reports import AssignReportRequest, assign_report, list_reports, update_report
from app.models import DMA, DMAManager, Report, Team, Utility, UtilityManager
from app.models.business import Notification
from app.schemas.business import ExpectedReportRoute, ReportUpdate
from app.security.dependencies import CurrentUser


@pytest.mark.asyncio
async def test_shared_routing_handoff_keeps_the_first_route(db, admin_user):
    utility = Utility(name="Routing test utility")
    other_utility = Utility(name="Other routing test utility")
    db.add_all([utility, other_utility])
    db.flush()
    dma = DMA(name="Destination", utility_id=utility.id)
    other_dma = DMA(name="Other destination", utility_id=other_utility.id)
    manager = UtilityManager(
        name="Utility manager", email="route-util@example.com", password="unused",
        utility_id=utility.id, setup_completed_at=datetime.utcnow(),
    )
    report = Report(
        tracking_id="ROUTING-TEST", latitude=-6.8, longitude=39.28,
        reporter_name="Anonymous", reporter_phone="", leakage_type="unknown",
        sla_deadline=datetime.utcnow(),
        description="Water is coming through the pavement.\nBeside the school gate.",
        utility_id=utility.id,
    )
    db.add_all([dma, other_dma, manager, report])
    db.flush()
    dma_manager = DMAManager(
        name="DMA manager", email="route-dma@example.com", password="unused",
        utility_id=utility.id, dma_id=dma.id, setup_completed_at=datetime.utcnow(),
    )
    team = Team(name="Repair crew", dma_id=dma.id)
    db.add_all([dma_manager, team])
    db.commit()

    request = Request({"type": "http", "method": "PUT", "path": f"/api/reports/{report.id}", "headers": []})
    admin = CurrentUser(id=admin_user.id, email=admin_user.email, user_type="user")
    utility_actor = CurrentUser(
        id=manager.id, email=manager.email, user_type="utility_manager", utility_id=utility.id,
    )
    dma_actor = CurrentUser(id=dma_manager.id, email=dma_manager.email, user_type="dma_manager", dma_id=dma.id)
    expected = ExpectedReportRoute(utility_id=utility.id, dma_id=None)
    for actor in (utility_actor, admin):
        queue = await list_reports(
            dma_id=None, utility_id=None, status_filter=None, priority_filter=None,
            report_type_filter=None, search=None, user_id=None, needs_routing=True,
            needs_assignment=False, skip=0, limit=50, has_coordinates=False,
            current_user=actor, db=db,
        )
        assert report.id in {item.id for item in queue.items}

    with pytest.raises(HTTPException) as outside:
        await update_report(report.id, ReportUpdate(dma_id=other_dma.id), request, utility_actor, db)
    assert outside.value.status_code == 400

    routed = await update_report(
        report.id, ReportUpdate(utility_id=utility.id, dma_id=dma.id, expected_route=expected),
        request, utility_actor, db,
    )
    assert routed.description == report.description
    assert db.query(Notification).filter_by(dma_mgr_id=dma_manager.id).count() == 1

    with pytest.raises(HTTPException) as stale:
        await update_report(
            report.id,
            ReportUpdate(utility_id=other_utility.id, dma_id=other_dma.id, expected_route=expected),
            request, admin, db,
        )
    assert stale.value.status_code == 409

    await assign_report(report.id, AssignReportRequest(team_id=team.id), request, dma_actor, db)
    unchanged = await update_report(
        report.id, ReportUpdate(utility_id=utility.id, dma_id=dma.id), request, admin, db,
    )
    assert unchanged.team_id == team.id

    corrected = await update_report(
        report.id, ReportUpdate(utility_id=other_utility.id, dma_id=other_dma.id),
        request, admin, db,
    )
    assert corrected.utility_id == other_utility.id
    assert corrected.dma_id == other_dma.id
    assert corrected.team_id is None
    assert corrected.status == "new"
