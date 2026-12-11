from typing import List
from pydantic import BaseModel


class ArtisanInput(BaseModel):
    artisan_id: str
    rating: float
    available_capacity: int


class AllocationResultItem(BaseModel):
    artisan_id: str
    allocated_quantity: int
    allocation_weight: float
    allocation_percentage: float


def compute_weighted_allocation(
    total_quantity: int, artisans: List[ArtisanInput]
) -> List[AllocationResultItem]:
    """
    Deterministic weighted capacity allocation matching the Kottrav.ai MVP specification:
    Weight = Artisan Rating * Available Capacity
    """
    eligible = [a for a in artisans if a.available_capacity > 0 and a.rating > 0]
    if not eligible or total_quantity <= 0:
        return []

    total_cap = sum(a.available_capacity for a in eligible)
    target = min(total_quantity, total_cap)

    allocated = {a.artisan_id: 0 for a in eligible}
    remaining = target

    for _ in range(50):
        if remaining <= 0:
            break
        active = [a for a in eligible if a.available_capacity - allocated[a.artisan_id] > 0]
        if not active:
            break
        weights = {a.artisan_id: a.rating * (a.available_capacity - allocated[a.artisan_id]) for a in active}
        sum_w = sum(weights.values())
        if sum_w <= 0:
            break

        remainders = []
        pass_alloc = 0
        for a in active:
            rem_cap = a.available_capacity - allocated[a.artisan_id]
            exact = (remaining * weights[a.artisan_id]) / sum_w
            floored = min(int(exact), rem_cap)
            allocated[a.artisan_id] += floored
            pass_alloc += floored
            remainders.append((exact - int(exact), a.rating, a.artisan_id))

        remaining -= pass_alloc
        if remaining > 0:
            remainders.sort(reverse=True)
            for _, _, aid in remainders:
                if remaining <= 0:
                    break
                art = next(x for x in eligible if x.artisan_id == aid)
                if art.available_capacity - allocated[aid] > 0:
                    allocated[aid] += 1
                    remaining -= 1

    total_out = sum(allocated.values()) or 1
    return [
        AllocationResultItem(
            artisan_id=a.artisan_id,
            allocated_quantity=allocated[a.artisan_id],
            allocation_weight=round(a.rating * a.available_capacity, 2),
            allocation_percentage=round((allocated[a.artisan_id] / total_out) * 100, 2),
        )
        for a in eligible
    ]
