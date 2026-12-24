"""Label for tests that read the private SGExam corpus under data/.

The papers are third-party material and are not in the repository. These tests
fail without them; "pytest -m 'not private_corpus'" leaves them out by name.
No pytest import here: run_regression_v6.py runs the tests with plain unittest
in the OCR environment, which does not have it.
"""


def private_corpus(test):
    test.private_corpus = True
    return test
