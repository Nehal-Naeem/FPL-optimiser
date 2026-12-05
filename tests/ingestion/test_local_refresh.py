import pytest

from scripts import local_refresh


def test_pinned_dbt_version_comes_from_production_requirements():
    assert local_refresh.pinned_dbt_core() == "1.10.15"


def test_dbt_check_accepts_the_pinned_version(tmp_path):
    (tmp_path / "dbt").write_text("")
    local_refresh.check_dbt(installed="1.10.15", bin_dir=tmp_path)


@pytest.mark.parametrize("installed", ["2.0.0a5", "1.11.0", None])
def test_dbt_check_rejects_unpinned_versions_before_any_bigquery_work(tmp_path, installed):
    (tmp_path / "dbt").write_text("")
    with pytest.raises(SystemExit, match="dbt-core==1.10.15"):
        local_refresh.check_dbt(installed=installed, bin_dir=tmp_path)


def test_dbt_check_requires_dbt_beside_the_interpreter(tmp_path):
    with pytest.raises(SystemExit, match="dbt executable"):
        local_refresh.check_dbt(installed="1.10.15", bin_dir=tmp_path)
