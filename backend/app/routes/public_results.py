from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Election, IrevPortalPublication, IrevPortalSource, PartyResult, PollingUnit, ResultEvidence, ResultSubmission, Ward


router = APIRouter(
    prefix="/api/public",
    tags=["Public Election Results"],
)


@router.get("/polling-unit-results")
def public_polling_unit_results(
    election_id: int,
    lga: str,
    db: Session = Depends(get_db),
    offset: int = Query(default=0, ge=0),
):
    """Page through public vote figures without exposing agent or evidence records."""
    page_size = 25
    ranked_submissions = (
        select(
            ResultSubmission.id.label("submission_id"),
            func.row_number().over(
                partition_by=ResultSubmission.polling_unit_id,
                order_by=(
                    ResultSubmission.submitted_at.desc(),
                    ResultSubmission.id.desc(),
                ),
            ).label("submission_rank"),
        )
        .where(
            ResultSubmission.election_id == election_id,
            ResultSubmission.verification_status == "verified",
        )
        .subquery()
    )
    latest_submission_ids = select(ranked_submissions.c.submission_id).where(
        ranked_submissions.c.submission_rank == 1
    )
    rows = db.execute(
        select(
            ResultSubmission.id, PollingUnit.code, PollingUnit.name, PollingUnit.ward,
            ResultSubmission.valid_votes, ResultSubmission.rejected_votes,
            ResultSubmission.verification_status,
        )
        .select_from(ResultSubmission)
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .join(Election, Election.id == ResultSubmission.election_id)
        .where(
            Election.id == election_id,
            Election.state.ilike("rivers"),
            PollingUnit.state.ilike("rivers"),
            PollingUnit.lga == lga,
            ResultSubmission.id.in_(latest_submission_ids),
        )
        .order_by(ResultSubmission.id)
        .offset(offset)
        .limit(page_size + 1)
    ).all()
    page = rows[:page_size]
    totals = defaultdict(list)
    if page:
        for submission_id, party, votes in db.execute(
            select(PartyResult.submission_id, PartyResult.party, PartyResult.votes)
            .where(PartyResult.submission_id.in_([row.id for row in page]))
            .order_by(PartyResult.party)
        ):
            totals[submission_id].append({"party": party, "votes": votes})

    return {
        "reports": [
            {
                "id": row.id, "code": row.code, "name": row.name, "ward": row.ward,
                "valid_votes": row.valid_votes, "rejected_votes": row.rejected_votes,
                "verification_status": row.verification_status,
                "party_totals": totals[row.id],
            }
            for row in page
        ],
        "next_offset": offset + page_size if len(rows) > page_size else None,
    }


@router.get("/election-overview")
def public_election_overview(
    race: str | None = None,
    db: Session = Depends(get_db),
    election_id: int | None = None,
):
    """Return a privacy-safe summary of the administrator-selected election."""

    query = select(Election).where(Election.state == "Rivers")
    reported_elections = (
        select(ResultSubmission.election_id)
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .where(PollingUnit.state == "Rivers")
    )
    public_elections = db.scalars(
        query.where(Election.is_active.is_(True) | Election.id.in_(reported_elections))
        .order_by(Election.is_active.desc(), Election.election_date.desc(), Election.id.desc())
    ).all()
    if election_id is not None:
        query = query.where(Election.id == election_id)
        query = query.where(Election.is_active.is_(True) | Election.id.in_(reported_elections))
    elif race:
        normalized_race = race.strip().lower()
        race_term = "president" if normalized_race == "presidential" else "governor"
        query = query.where(func.lower(Election.name).contains(race_term))
    election = db.scalar(
        query.order_by(Election.is_active.desc(), Election.id.desc()).limit(1)
    )
    if election_id is not None and election is None:
        raise HTTPException(status_code=404, detail="Public results for this election are unavailable.")

    available_elections = [{"id": item.id, "name": item.name} for item in public_elections]

    total_polling_units = db.scalar(
        select(func.count(PollingUnit.id)).where(
            PollingUnit.state == "Rivers"
        )
    ) or 0

    if election is None:
        return {
            "state": "Rivers",
            "data_type": "unofficial_agent_submitted",
            "election": None,
            "available_elections": available_elections,
            "last_updated": None,
            "total_polling_units": total_polling_units,
            "submitted_polling_units": 0,
            "submission_coverage_percent": None,
            "party_totals": [],
            "lga_results": [],
            "updates": [],
        }

    # Count the newest submitted report for each polling unit, regardless of
    # administrator review. Public figures are provisional and carry their status.
    ranked_submissions = (
        select(
            ResultSubmission.id.label("submission_id"),
            func.row_number().over(
                partition_by=(
                    ResultSubmission.election_id,
                    ResultSubmission.polling_unit_id,
                ),
                order_by=(
                    ResultSubmission.submitted_at.desc(),
                    ResultSubmission.id.desc(),
                ),
            ).label("submission_rank"),
        )
        .where(ResultSubmission.election_id == election.id)
        .subquery()
    )
    latest_submission_ids = select(ranked_submissions.c.submission_id).where(
        ranked_submissions.c.submission_rank == 1
    )
    submission_filter = (
        ResultSubmission.election_id == election.id,
        ResultSubmission.id.in_(latest_submission_ids),
        PollingUnit.state == "Rivers",
    )

    # Public aggregates use the newest report that is not rejected or under review.
    # This keeps provisional submitted figures visible while excluding conflicts
    # awaiting review. If a newer report is under review, the prior eligible
    # report remains the public figure until the review is resolved.
    ranked_public_submissions = (
        select(
            ResultSubmission.id.label("submission_id"),
            func.row_number().over(
                partition_by=(
                    ResultSubmission.election_id,
                    ResultSubmission.polling_unit_id,
                ),
                order_by=(
                    ResultSubmission.submitted_at.desc(),
                    ResultSubmission.id.desc(),
                ),
            ).label("submission_rank"),
        )
        .where(
            ResultSubmission.election_id == election.id,
            ResultSubmission.verification_status.notin_(("under_review", "rejected")),
        )
        .subquery()
    )
    latest_public_submission_ids = select(
        ranked_public_submissions.c.submission_id
    ).where(ranked_public_submissions.c.submission_rank == 1)
    public_party_filter = (
        ResultSubmission.election_id == election.id,
        ResultSubmission.id.in_(latest_public_submission_ids),
        PollingUnit.state == "Rivers",
    )
    submitted_polling_units = db.scalar(
        select(func.count(func.distinct(ResultSubmission.polling_unit_id)))
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .where(*submission_filter)
    ) or 0

    last_updated = db.scalar(
        select(func.max(ResultSubmission.submitted_at))
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .where(*submission_filter)
    )

    party_rows = db.execute(
        select(
            PartyResult.party,
            func.sum(PartyResult.votes).label("votes"),
        )
        .join(
            ResultSubmission,
            ResultSubmission.id == PartyResult.submission_id,
        )
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .where(*public_party_filter)
        .group_by(PartyResult.party)
        .order_by(func.sum(PartyResult.votes).desc())
    ).all()

    lga_unit_rows = db.execute(
        select(PollingUnit.lga, func.count(PollingUnit.id))
        .where(PollingUnit.state == "Rivers")
        .group_by(PollingUnit.lga)
        .order_by(PollingUnit.lga)
    ).all()

    lga_ward_rows = db.execute(
        select(Ward.lga, func.count(Ward.id))
        .where(Ward.state == "Rivers")
        .group_by(Ward.lga)
    ).all()
    wards_by_lga = dict(lga_ward_rows)

    lga_latest_submission_rows = db.execute(
        select(PollingUnit.lga, func.max(ResultSubmission.submitted_at))
        .join(ResultSubmission, ResultSubmission.polling_unit_id == PollingUnit.id)
        .where(*submission_filter)
        .group_by(PollingUnit.lga)
    ).all()

    latest_submission_by_lga = dict(lga_latest_submission_rows)

    lga_submission_rows = db.execute(
        select(
            PollingUnit.lga,
            func.count(func.distinct(ResultSubmission.polling_unit_id)),
        )
        .join(ResultSubmission, ResultSubmission.polling_unit_id == PollingUnit.id)
        .where(*submission_filter)
        .group_by(PollingUnit.lga)
    ).all()

    lga_party_rows = db.execute(
        select(
            PollingUnit.lga,
            PartyResult.party,
            func.sum(PartyResult.votes).label("votes"),
        )
        .join(ResultSubmission, ResultSubmission.polling_unit_id == PollingUnit.id)
        .join(PartyResult, PartyResult.submission_id == ResultSubmission.id)
        .where(*public_party_filter)
        .group_by(PollingUnit.lga, PartyResult.party)
        .order_by(PollingUnit.lga, func.sum(PartyResult.votes).desc())
    ).all()

    submissions_by_lga = dict(lga_submission_rows)
    parties_by_lga: dict[str, list[dict]] = defaultdict(list)

    for lga, party, votes in lga_party_rows:
        parties_by_lga[lga].append(
            {"party": party, "votes": int(votes or 0)}
        )

    lga_results = []
    for lga, total_units in lga_unit_rows:
        submitted_units = submissions_by_lga.get(lga, 0)
        parties = parties_by_lga.get(lga, [])
        leader = parties[0] if parties and parties[0]["votes"] > 0 else None
        total_valid_votes = sum(party["votes"] for party in parties)
        leader_percentage = (
            round(leader["votes"] / total_valid_votes * 100, 2)
            if leader and total_valid_votes
            else 0
        )
        coverage = (
            round(submitted_units / total_units * 100, 2)
            if total_units
            else None
        )
        lga_results.append(
            {
                "lga": lga,
                "total_wards": wards_by_lga.get(lga, 0),
                "total_polling_units": total_units,
                "submitted_polling_units": submitted_units,
                "coverage_percent": coverage,
                "latest_submission_at": latest_submission_by_lga.get(lga).isoformat() if latest_submission_by_lga.get(lga) else None,
                "leader": leader,
                "leader_percentage": leader_percentage,
                "total_valid_votes": total_valid_votes,
                "party_totals": parties,
            }
        )

    recent_rows = db.execute(
        select(
            ResultSubmission.id,
            ResultSubmission.submitted_at,
            ResultSubmission.is_flagged,
            ResultSubmission.verification_status,
            PollingUnit,
        )
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .where(*submission_filter)
        .order_by(ResultSubmission.submitted_at.desc(), ResultSubmission.id.desc())
        .limit(12)
    ).all()

    recent_ids = [submission_id for submission_id, _, _, _, _ in recent_rows]
    recent_parties: dict[int, list[dict]] = defaultdict(list)

    if recent_ids:
        recent_party_rows = db.execute(
            select(PartyResult.submission_id, PartyResult.party, PartyResult.votes)
            .where(PartyResult.submission_id.in_(recent_ids))
            .order_by(PartyResult.submission_id, PartyResult.votes.desc())
        ).all()
        for submission_id, party, votes in recent_party_rows:
            recent_parties[submission_id].append(
                {"party": party, "votes": votes}
            )

    updates = []
    for submission_id, submitted_at, is_flagged, verification_status, unit in recent_rows:
        parties = recent_parties.get(submission_id, [])
        updates.append(
            {
                "id": submission_id,
                "submitted_at": submitted_at,
                "lga": unit.lga,
                "ward": unit.ward,
                "polling_unit_name": unit.name,
                "polling_unit_code": unit.code,
                "leading_party": parties[0] if parties else None,
                "party_totals": parties,
                "is_flagged": is_flagged,
                "verification_status": verification_status,
            }
        )

    coverage = (
        round(submitted_polling_units / total_polling_units * 100, 2)
        if total_polling_units
        else None
    )

    return {
        "state": "Rivers",
        "data_type": "unofficial_agent_submitted",
        "available_elections": available_elections,
        "election": {
            "id": election.id,
            "name": election.name,
            "election_date": election.election_date,
        },
        "last_updated": last_updated,
        "total_polling_units": total_polling_units,
        "submitted_polling_units": submitted_polling_units,
        "submission_coverage_percent": coverage,
        "party_totals": [
            {"party": party, "votes": int(votes or 0)}
            for party, votes in party_rows
        ],
        "lga_results": lga_results,
        "updates": updates,
    }




@router.get("/candidate-standing")
def public_candidate_standing(
    election_id: int,
    party: str = Query(min_length=1, max_length=30),
    db: Session = Depends(get_db),
):
    """Where one party's candidate stands: votes, position and areas led.

    Unofficial, using the same reports as the public totals. A tie is not a lead.
    """
    election = db.get(Election, election_id)
    if election is None or election.state.strip().lower() != "rivers":
        raise HTTPException(status_code=404, detail="Election not found.")
    ranked = (
        select(
            ResultSubmission.id.label("submission_id"),
            func.row_number().over(
                partition_by=ResultSubmission.polling_unit_id,
                order_by=(ResultSubmission.submitted_at.desc(), ResultSubmission.id.desc()),
            ).label("submission_rank"),
        )
        .where(
            ResultSubmission.election_id == election.id,
            ResultSubmission.verification_status.notin_(("under_review", "rejected")),
        )
        .subquery()
    )
    rows = db.execute(
        select(PollingUnit.lga, PollingUnit.ward, PollingUnit.id, PartyResult.party, PartyResult.votes)
        .join(ResultSubmission, ResultSubmission.polling_unit_id == PollingUnit.id)
        .join(PartyResult, PartyResult.submission_id == ResultSubmission.id)
        .where(
            PollingUnit.state == "Rivers",
            ResultSubmission.id.in_(select(ranked.c.submission_id).where(ranked.c.submission_rank == 1)),
        )
    ).all()

    code = party.strip().upper()
    state: dict[str, int] = defaultdict(int)
    areas: dict[str, dict] = {key: defaultdict(lambda: defaultdict(int)) for key in ("units", "wards", "lgas")}
    for lga, ward, unit_id, name, votes in rows:
        name = name.strip().upper()
        votes = int(votes or 0)
        state[name] += votes
        areas["units"][unit_id][name] += votes
        areas["wards"][(lga, ward)][name] += votes
        areas["lgas"][lga][name] += votes

    def leads(tally):
        mine = tally.get(code, 0)
        return mine > 0 and all(mine > votes for name, votes in tally.items() if name != code)

    totals = {
        "units": db.scalar(select(func.count(PollingUnit.id)).where(PollingUnit.state == "Rivers")) or 0,
        "wards": db.scalar(select(func.count(Ward.id)).where(Ward.state == "Rivers")) or 0,
        "lgas": db.scalar(select(func.count(func.distinct(PollingUnit.lga))).where(PollingUnit.state == "Rivers")) or 0,
    }
    votes = state.get(code, 0)
    all_votes = sum(state.values())
    summary = {
        key: {
            "leading": sum(1 for tally in groups.values() if leads(tally)),
            "reported": len(groups),
            "total": totals[key],
        }
        for key, groups in areas.items()
    }
    summary["lgas"]["with_25_percent"] = sum(
        1 for tally in areas["lgas"].values()
        if sum(tally.values()) and tally.get(code, 0) * 4 >= sum(tally.values())
    )
    return {
        "party": code,
        "votes": votes,
        "share_percent": round(votes / all_votes * 100, 2) if all_votes else 0,
        "position": 1 + sum(1 for other in state.values() if other > votes) if votes else None,
        "tied": bool(votes) and list(state.values()).count(votes) > 1,
        "parties_with_votes": sum(1 for other in state.values() if other > 0),
        "polling_units": summary["units"],
        "wards": summary["wards"],
        "lgas": summary["lgas"],
        "official_declaration": False,
    }


@router.get("/lga-geography")
def public_lga_geography(lga: str = Query(min_length=2, max_length=100), election_id: int | None = None, db: Session = Depends(get_db)):
    """Return all wards and polling units in an LGA, including units awaiting results."""
    election = db.get(Election, election_id) if election_id is not None else None
    if election_id is not None and (election is None or election.state.strip().lower() != "rivers"):
        raise HTTPException(status_code=404, detail="Election not found.")
    wards = db.scalars(select(Ward).where(Ward.state.ilike("rivers"), Ward.lga == lga).order_by(Ward.ward_number, Ward.name)).all()
    units = db.scalars(select(PollingUnit).where(PollingUnit.state.ilike("rivers"), PollingUnit.lga == lga).order_by(PollingUnit.ward, PollingUnit.code)).all()
    latest_by_unit = {}
    unit_ids = [unit.id for unit in units]
    if election is not None and unit_ids:
        rows = db.execute(select(ResultSubmission, PollingUnit.id).join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id).where(ResultSubmission.election_id == election.id, PollingUnit.id.in_(unit_ids)).order_by(ResultSubmission.submitted_at.desc(), ResultSubmission.id.desc())).all()
        for submission, unit_id in rows:
            latest_by_unit.setdefault(unit_id, submission)
    party_totals = defaultdict(list)
    submission_ids = [item.id for item in latest_by_unit.values()]
    if submission_ids:
        for submission_id, party, votes in db.execute(select(PartyResult.submission_id, PartyResult.party, PartyResult.votes).where(PartyResult.submission_id.in_(submission_ids)).order_by(PartyResult.party)):
            party_totals[submission_id].append({"party": party, "votes": int(votes or 0)})
    evidence_by_submission = defaultdict(list)
    if submission_ids:
        for evidence_id, submission_id in db.execute(
            select(ResultEvidence.id, ResultEvidence.submission_id)
            .where(ResultEvidence.submission_id.in_(submission_ids))
            .order_by(ResultEvidence.uploaded_at.desc(), ResultEvidence.id.desc())
        ):
            evidence_by_submission[submission_id].append(evidence_id)
    units_by_ward = defaultdict(list)
    for unit in units:
        submission = latest_by_unit.get(unit.id)
        units_by_ward[unit.ward].append({
            "id": unit.id, "code": unit.code, "name": unit.name, "registered_voters": None,
            "result_status": "submitted" if submission else "awaiting",
            "submission_id": submission.id if submission else None,
            "evidence_ids": evidence_by_submission.get(submission.id, []) if submission else [],
            "verification_status": submission.verification_status if submission else None,
            "submitted_at": submission.submitted_at.isoformat() if submission and submission.submitted_at else None,
            "accredited_voters": submission.accredited_voters if submission else None,
            "valid_votes": submission.valid_votes if submission else None,
            "rejected_votes": submission.rejected_votes if submission else None,
            "party_totals": party_totals.get(submission.id, []) if submission else [],
        })
    ward_rows = []
    for ward in wards:
        ward_units = units_by_ward.get(ward.name, [])
        ward_rows.append({
            "id": ward.id, "name": ward.name, "ward_number": ward.ward_number,
            "total_polling_units": len(ward_units),
            "submitted_polling_units": sum(1 for unit in ward_units if unit["result_status"] == "submitted"),
            "registered_voters": None, "units": ward_units,
        })
    return {
        "state": "Rivers", "lga": lga, "election_id": election.id if election else None,
        "total_wards": len(wards), "total_polling_units": len(units),
        "submitted_polling_units": sum(row["submitted_polling_units"] for row in ward_rows),
        "registered_voters": None,
        "registered_voters_source_status": "not_available_per_lga_ward_or_polling_unit",
        "wards": ward_rows,
    }


@router.get("/result-evidence/{evidence_id}/sheet")
def public_result_evidence_sheet(evidence_id: int, db: Session = Depends(get_db)):
    """Serve the submitted polling-unit result sheet without exposing agent details."""
    row = db.execute(
        select(ResultEvidence.image_data, ResultEvidence.file_path)
        .join(ResultSubmission, ResultSubmission.id == ResultEvidence.submission_id)
        .join(Election, Election.id == ResultSubmission.election_id)
        .join(PollingUnit, PollingUnit.id == ResultSubmission.polling_unit_id)
        .where(
            ResultEvidence.id == evidence_id,
            Election.state.ilike("rivers"),
            PollingUnit.state.ilike("rivers"),
        )
    ).first()
    if row is None or not row.image_data:
        raise HTTPException(404, "Submitted result sheet is unavailable.")
    media_type = "image/png" if row.file_path.lower().endswith(".png") else "image/jpeg"
    return Response(content=row.image_data, media_type=media_type)


@router.get("/irev-publications")
def public_irev_publications(
    limit: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Expose public IReV document references and clearly unverified OCR proposals."""
    rows = db.execute(
        select(IrevPortalPublication, IrevPortalSource)
        .join(IrevPortalSource, IrevPortalSource.id == IrevPortalPublication.source_id)
        .where(IrevPortalSource.state.ilike("rivers"))
        .order_by(IrevPortalPublication.first_seen_at.desc(), IrevPortalPublication.id.desc())
        .limit(limit)
    ).all()
    return {
        "source": "INEC IReV public pages",
        "data_type": "irev_published_documents_machine_extracted_unverified",
        "publications": [
            {
                "id": item.id,
                "source_label": source.label,
                "document_url": item.document_url,
                "polling_unit_code": item.polling_unit_code or (
                    (item.extraction_data or {}).get("polling_unit_codes", [])[0]
                    if len((item.extraction_data or {}).get("polling_unit_codes", [])) == 1
                    else None
                ),
                "polling_unit_name": item.polling_unit_name,
                "first_seen_at": item.first_seen_at.isoformat(),
                "extraction_status": item.extraction_status,
                "party_results": ((item.extraction_data or {}).get("reviewed_data") or {}).get(
                    "party_results", (item.extraction_data or {}).get("party_results", {})
                ),
                "accredited_voters": ((item.extraction_data or {}).get("reviewed_data") or {}).get(
                    "accredited_voters", (item.extraction_data or {}).get("accredited_voters")
                ),
                "valid_votes": ((item.extraction_data or {}).get("reviewed_data") or {}).get(
                    "valid_votes", (item.extraction_data or {}).get("valid_votes")
                ),
                "rejected_votes": ((item.extraction_data or {}).get("reviewed_data") or {}).get(
                    "rejected_votes", (item.extraction_data or {}).get("rejected_votes")
                ),
                "needs_human_review": bool((item.extraction_data or {}).get("needs_human_review", True)),
                "reviewed_by_name": ((item.extraction_data or {}).get("reviewed_data") or {}).get("reviewed_by_name"),
                "reviewed_at": ((item.extraction_data or {}).get("reviewed_data") or {}).get("reviewed_at"),
                "official_declaration": False,
            }
            for item, source in rows
        ],
    }
