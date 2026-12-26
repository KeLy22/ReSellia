import unittest
from unittest.mock import patch

import app


class SentimentTests(unittest.TestCase):
    def test_positive_negative_neutral_and_misspelled_examples(self):
        examples = {
            "excellent quality, highly recommend": 1,
            "very gud product": 1,
            "very badd product...": 0,
            "very baaad product": 0,
            "not good at all": 0,
            "the product is average": 2,
            "not bad": 1,
        }

        client = app.app.test_client()
        for text, expected in examples.items():
            with self.subTest(text=text):
                response = client.post("/predict", json={"text": text, "rating": 3})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.get_json()["sentiment"], expected)

    def test_unavailable_model_falls_back_to_rating_not_positive(self):
        client = app.app.test_client()
        with patch.object(app, "model", None), patch.object(app, "vectorizer", None):
            for rating, expected in [(1, 0), (3, 2), (5, 1)]:
                with self.subTest(rating=rating):
                    response = client.post(
                        "/predict",
                        json={"text": "a comment without a known sentiment term", "rating": rating},
                    )
                    self.assertEqual(response.get_json()["sentiment"], expected)


if __name__ == "__main__":
    unittest.main()
