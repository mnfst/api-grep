import requests

GRADER = "https://api.example-grader.com"


def post(url, payload):
    return requests.post(url, json=payload, timeout=30)


def submit(path, payload):
    return post(f"{GRADER}/v1{path}", payload)


def grade(kind, answer):
    return submit(f"/grade/{kind}", {"answer": answer})


def grade_math(answer):
    return grade("math", answer)


def score(source, answer):
    if source == "math":
        return grade_math(answer)
    return 0.0


def compute_score(source, answer, **kwargs):
    return score(source, answer)


def evaluate(row):
    return compute_score(row["source"], row["answer"])


def run_suite(row):
    # seven wrappers away from the request: listed as not followed
    return evaluate(row)
