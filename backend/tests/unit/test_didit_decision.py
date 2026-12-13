from app.integrations.kyc.didit import normalize_decision
from app.modules.kyc.state import map_provider_status


def item(status: str, **extra: object) -> dict[str, object]:
    return {"node_id": "n", "status": status, **extra}


def test_bvn_workflow_approval_reads_database_validations_and_face_checks() -> None:
    decision = normalize_decision(
        {
            "status": "Approved",
            "database_validations": [item("Approved", screened_data={"bvn": "22234918239"})],
            "liveness_checks": [item("Approved")],
            "face_matches": [item("Approved")],
        }
    )
    assert (decision.identity_status_raw, decision.liveness_status_raw) == ("passed", "passed")
    assert decision.id_number == "22234918239"
    # Our state machine now approves it (before, identity stayed "not_started": stuck in review).
    assert map_provider_status("Approved", "passed", "passed").overall_status == "approved"


def test_a_declined_instance_fails_the_part_even_if_another_passed() -> None:
    decision = normalize_decision(
        {
            "status": "Declined",
            "id_verifications": [item("Approved", document_number="A123")],
            "face_matches": [
                item("Declined", warnings=[{"risk": "LOW_FACE_MATCH_SIMILARITY"}]),
                item("Approved"),
            ],
        }
    )
    assert decision.identity_status_raw == "passed"
    assert decision.liveness_status_raw == "failed"
    assert decision.reason_raw == "LOW_FACE_MATCH_SIMILARITY"


def test_review_waits_and_missing_checks_are_not_started() -> None:
    decision = normalize_decision(
        {"status": "In Review", "database_validations": [item("In Review")]}
    )
    assert decision.identity_status_raw == "pending_review"
    assert decision.liveness_status_raw == "not_started"
    # Rule 9.5: identity and liveness must both pass. A liveness check that never ran holds the
    # approval for review instead of approving it.
    held = map_provider_status("Approved", "passed", "not_started")
    assert (held.overall_status, held.liveness_status) == ("pending_review", "not_started")


def test_an_approval_with_a_failed_check_is_not_approved() -> None:
    for identity, liveness in (
        ("passed", "failed"),
        ("failed", "passed"),
        ("not_started", "passed"),
    ):
        result = map_provider_status("Approved", identity, liveness)
        assert result.overall_status == "pending_review", (identity, liveness)
        assert (result.identity_status, result.liveness_status) == (identity, liveness)


def test_a_reviewer_approval_in_the_didit_console_approves() -> None:
    # A manual approval leaves the check that was held (e.g. an ID number mismatch) "In Review".
    decision = normalize_decision(
        {
            "status": "Approved",
            "id_verifications": [item("In Review")],
            "liveness_checks": [item("Approved")],
        }
    )
    result = map_provider_status(
        decision.status_raw, decision.identity_status_raw, decision.liveness_status_raw
    )
    assert (result.overall_status, result.identity_status, result.liveness_status) == (
        "approved",
        "passed",
        "passed",
    )


def test_legacy_singular_keys_are_ignored() -> None:
    decision = normalize_decision({"status": "Approved", "id_verification": item("Approved")})
    assert decision.identity_status_raw == "not_started"
    assert decision.id_number is None
