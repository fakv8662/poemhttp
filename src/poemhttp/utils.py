from typing import Sequence

from sqlalchemy import Row

def get_poems_dict(poems: Sequence[Row[int, str]]) -> dict[int, str]:
    response = dict()

    for row in poems:
        if not response.get(row[0]):
            response[row[0]] = row[1]

    return response