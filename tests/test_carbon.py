import pytest

from deeptraffic import carbon


def test_factor_adds_the_three_gases():
    assert carbon.grams_per_km("car") == pytest.approx(309.4691 + 0.5189 * 28 + 0.0146 * 265)
    assert carbon.grams_per_km("motorcycle") == pytest.approx(72.857, abs=1e-3)


def test_scenario_units_and_spread():
    # 1,000 cars x 2 km x 327.87 g/km = 655.7 kg
    result = carbon.scenario({"car": 1000}, 2)
    assert result["base"]["car"] == pytest.approx(655.73, abs=0.05)
    assert result["low"]["car"] == pytest.approx(result["base"]["car"] / 2)
    assert result["high"]["car"] == pytest.approx(result["base"]["car"] * 1.5)


def test_scenario_scales_with_vehicles_and_accepts_zero():
    one, two = (sum(carbon.scenario({"car": n, "bus": n}, 1)["base"].values()) for n in (10, 20))
    assert two == pytest.approx(2 * one)
    assert sum(carbon.scenario(dict.fromkeys(carbon.FACTORS, 0), 5)["high"].values()) == 0


@pytest.mark.parametrize("counts, km", [({"car": -1}, 1), ({"car": 1}, -1), ({"car": float("nan")}, 1), ({"tram": 1}, 1)])
def test_scenario_rejects_bad_input(counts, km):
    with pytest.raises(ValueError):
        carbon.scenario(counts, km)
