from typing import List


def baseline_demand_forecast(historical_quantities: List[int]) -> dict:
    """
    Transparent rule-based baseline until multi-quarter seasonal training data exists.
    """
    if not historical_quantities:
        return {"projected_next_cycle": 0, "methodology": "No historical orders available"}
    avg = sum(historical_quantities) / len(historical_quantities)
    return {
        "projected_next_cycle": round(avg * 1.1),
        "methodology": "Historical average + 10% cluster growth buffer",
    }
