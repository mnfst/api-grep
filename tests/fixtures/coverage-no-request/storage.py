import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from openai.types.chat import ChatCompletionMessageParam


def buckets(history: list[ChatCompletionMessageParam]):
    s3 = boto3.client("s3", config=Config(retries={"max_attempts": 3}))
    try:
        return s3.list_buckets()
    except ClientError:
        return None
