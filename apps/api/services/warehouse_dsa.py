"""
Warehouse Data Structures & Algorithms (Adapted in Python from ecommerce-warehouse-dsa)
Provides:
1. Merge Sort (O(n log n)) for deterministic inventory sorting by stock, value, SKU, or price.
2. Binary Search (O(log n)) for fast SKU lookup on sorted inventory.
3. Min-Heap Priority Queue (O(log n)) for low-stock restock priority alerts.
"""
from typing import List, Dict, Any, Optional, Callable


def _merge(
    left: List[Dict[str, Any]],
    right: List[Dict[str, Any]],
    key_fn: Callable[[Dict[str, Any]], Any],
    reverse: bool = False,
) -> List[Dict[str, Any]]:
    result: List[Dict[str, Any]] = []
    i = j = 0
    while i < len(left) and j < len(right):
        val_l = key_fn(left[i])
        val_r = key_fn(right[j])
        take_left = (val_l >= val_r) if reverse else (val_l <= val_r)
        if take_left:
            result.append(left[i])
            i += 1
        else:
            result.append(right[j])
            j += 1
    result.extend(left[i:])
    result.extend(right[j:])
    return result


def merge_sort_inventory(
    items: List[Dict[str, Any]],
    sort_by: str = "stock_asc",
) -> List[Dict[str, Any]]:
    """Sort warehouse items using Merge Sort (O(n log n))."""
    if len(items) <= 1:
        return list(items)

    key_map = {
        "stock_asc": (lambda x: x.get("stock", 0), False),
        "stock_desc": (lambda x: x.get("stock", 0), True),
        "value_desc": (lambda x: x.get("inventory_value", 0), True),
        "price_asc": (lambda x: x.get("price", 0), False),
        "price_desc": (lambda x: x.get("price", 0), True),
        "sku_asc": (lambda x: (x.get("sku") or "").upper(), False),
    }
    key_fn, reverse = key_map.get(sort_by, (lambda x: x.get("stock", 0), False))

    def _sort(arr: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        if len(arr) <= 1:
            return arr
        mid = len(arr) // 2
        left = _sort(arr[:mid])
        right = _sort(arr[mid:])
        return _merge(left, right, key_fn, reverse)

    return _sort(list(items))


def binary_search_by_sku(
    items: List[Dict[str, Any]],
    target_sku: str,
) -> Optional[Dict[str, Any]]:
    """Sort by SKU via Merge Sort, then find exact SKU with Binary Search (O(log n))."""
    if not target_sku:
        return None
    sorted_items = merge_sort_inventory(items, sort_by="sku_asc")
    target = target_sku.strip().upper()
    left, right = 0, len(sorted_items) - 1
    while left <= right:
        mid = (left + right) // 2
        mid_sku = (sorted_items[mid].get("sku") or "").upper()
        if mid_sku == target:
            return sorted_items[mid]
        if mid_sku < target:
            left = mid + 1
        else:
            right = mid - 1
    return None


class MinStockHeap:
    """Min-Heap Priority Queue (sift_up / sift_down) prioritizing lowest-stock items first."""

    def __init__(self) -> None:
        self._data: List[Dict[str, Any]] = []

    @staticmethod
    def _is_higher_priority(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
        # Lower stock = higher restock urgency; tie-break by higher price (higher revenue impact)
        if a["stock"] != b["stock"]:
            return a["stock"] < b["stock"]
        return a["price"] > b["price"]

    def _sift_up(self, idx: int) -> None:
        while idx > 0:
            parent = (idx - 1) // 2
            if not self._is_higher_priority(self._data[idx], self._data[parent]):
                break
            self._data[idx], self._data[parent] = self._data[parent], self._data[idx]
            idx = parent

    def _sift_down(self, idx: int) -> None:
        n = len(self._data)
        while True:
            best = idx
            left = 2 * idx + 1
            right = 2 * idx + 2
            if left < n and self._is_higher_priority(self._data[left], self._data[best]):
                best = left
            if right < n and self._is_higher_priority(self._data[right], self._data[best]):
                best = right
            if best == idx:
                break
            self._data[idx], self._data[best] = self._data[best], self._data[idx]
            idx = best

    def push(self, item: Dict[str, Any]) -> None:
        self._data.append(item)
        self._sift_up(len(self._data) - 1)

    def pop(self) -> Optional[Dict[str, Any]]:
        if not self._data:
            return None
        top = self._data[0]
        last = self._data.pop()
        if self._data:
            self._data[0] = last
            self._sift_down(0)
        return top

    def top_k(self, k: int) -> List[Dict[str, Any]]:
        clone = MinStockHeap()
        clone._data = list(self._data)
        result: List[Dict[str, Any]] = []
        while len(result) < k:
            item = clone.pop()
            if item is None:
                break
            result.append(item)
        return result
