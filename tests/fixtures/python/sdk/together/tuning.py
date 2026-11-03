from together import Together

client = Together()


def start(training_file):
    return client.fine_tuning.create(training_file=training_file, model="meta-llama/Meta-Llama-3.1-8B-Instruct-Reference", n_epochs=3)


def status(job_id):
    return client.fine_tuning.retrieve(job_id)


def queue(file_id):
    return client.batches.create_batch(file_id, "/v1/chat/completions")


def uploaded():
    return client.files.list()


def run_code(code):
    return client.code_interpreter.run(code=code, language="python")
