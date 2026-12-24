import pytest


def pytest_collection_modifyitems(items):
    for item in items:
        if getattr(item.obj, "private_corpus", False) or getattr(item.cls, "private_corpus", False):
            item.add_marker(pytest.mark.private_corpus)
