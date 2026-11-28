"""Unit tests for BusDekho rule-based ETA and carbon calculations."""

import unittest

from eta_calculator import (
    calculate_rule_based_eta,
    estimate_carbon_saved_kg,
    haversine_km,
)


class EtaCalculatorTests(unittest.TestCase):
    def test_rule_based_eta_matches_simulator_example(self) -> None:
        # Step 10 simulator example: 8 km at 30 km/h = 16.0 min + 4 min delay = 20.0 min
        res = calculate_rule_based_eta(
            remaining_distance_km=8.0,
            estimated_speed_kmh=30.0,
            delay_minutes=4.0,
            stop_wait_minutes=0.0,
        )
        self.assertEqual(res.travel_minutes, 16.0)
        self.assertEqual(res.predicted_eta_minutes, 20.0)
        self.assertEqual(res.method, "rule_based")

    def test_invalid_inputs_raise_value_error(self) -> None:
        with self.assertRaises(ValueError):
            calculate_rule_based_eta(-1.0, 30.0)
        with self.assertRaises(ValueError):
            calculate_rule_based_eta(5.0, 0.0)

    def test_haversine_distance_sanity(self) -> None:
        dist = haversine_km(28.6139, 77.2090, 28.6315, 77.2167)
        self.assertGreater(dist, 1.5)
        self.assertLess(dist, 3.0)

    def test_carbon_savings(self) -> None:
        self.assertAlmostEqual(estimate_carbon_saved_kg(10.0, "car"), 1.16, places=2)


if __name__ == "__main__":
    unittest.main()
