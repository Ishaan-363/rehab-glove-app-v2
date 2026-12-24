# Browser tests

These open the real app in Chromium, with a stand-in for Supabase (`stub_supabase.js`), so no
real account or internet is needed.

    pip install playwright && playwright install chromium
    python3 tests/browser/test_login.py   # sign-in screen, each person's data kept separate
    python3 tests/browser/test_v3.py      # every tab and feature

Each prints its checks and ends with `PROBLEMS: none` when everything works.
