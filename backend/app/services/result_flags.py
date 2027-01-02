"""Why the system flags a result, in words an administrator can act on."""

AI_REASONS = {
    "photo_of_screen": "The photo looks like it was taken from a screen, not from the original result sheet.",
    "possibly_edited": "The photo looks like it may have been edited.",
    "possibly_ai_generated": "The photo looks like it may have been made by AI.",
    "not_a_result_sheet": "The photo does not look like a result sheet.",
}


def anomalies(accredited: int, valid: int, rejected: int, votes: dict[str, int],
              registered: int | None = None) -> list[tuple[str, str, str]]:
    """Problems in the figures, as (type, severity, message)."""
    found = []
    if registered is not None and accredited > registered:
        found.append(("accredited_above_registered", "high",
                      f"{accredited:,} voters were accredited but only {registered:,} are registered at this unit."))
    if accredited and rejected / accredited > 0.10:
        found.append(("high_rejection_rate", "medium",
                      f"Rejected votes are {rejected:,} of {accredited:,} accredited voters "
                      f"({rejected / accredited:.0%}), above the 10% limit."))
    if valid and votes:
        party = max(votes, key=votes.get)
        if votes[party] / valid > 0.95:
            found.append(("dominant_party_share", "low",
                          f"{party} has {votes[party]:,} of {valid:,} valid votes "
                          f"({votes[party] / valid:.0%}), above 95%."))
    return found
