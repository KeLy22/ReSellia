import os
import re
import pandas as pd
from flask import Flask, request, jsonify
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

app = Flask(__name__)

# Global model and vectorizer
vectorizer = None
model = None

# Multilingual and Banglish sentiment indicators
NEGATIVE_PATTERNS = [
    r"\b(oto\s+beshi\s+)?(bala|bhalo|valo)\s+(nay|na|noi)\b",
    r"\b(beshi|khub)\s+(bhalo|valo)\s+na\b",
    r"\b(bhalo|valo|bala)\s+(nay|na|noi)\b",
    r"\b(kharap|kharaf|baje|faltu|jogonnho|bekar|bal|dorkar\s+nai|thik\s+na)\b",
    r"\b(bad|poor|awful)\b",
    r"\b(not\s+good|terrible|horrible|worst|poor\s+quality|damaged|disappointed|fake|fraud|rubbish|garbage|useless)\b",
    r"(খারাপ|ভালো\s+না|বাজে|ফালতু|জঘন্য|বেকার|পছন্দ\s+হয়নি|ভালো\s+নয়)"
]

NEUTRAL_PATTERNS = [
    r"\b(seems\s+)?okay\s+okay\b",
    r"\b(ok\s+ok|okay|motamoti|chole|thik\s+thak|tik\s+tak)\b",
    r"\b(average|nothing\s+special|fair|so\s+so|moderate|decent)\b",
    r"(মোটামুটি|চলবে|ঠিকঠাক|সাধারণ)"
]

POSITIVE_PATTERNS = [
    r"\b(khub|bujhi)\s+(bhalo|valo)\b",
    r"\b(darun|osharon|chomotkar|valobashi|bhalo\s+hoise|khub\s+sundor|shundor\s+hoise|shundor|sundor)\b",
    r"\b(amazing|excellent|great|wonderful|satisfied|love\s+it|highly\s+recommend|perfect|good\s+quality|good\s+product|awesome|very\s+good)\b",
    r"(অনেক\s+ভালো|সুন্দর|দারুণ|চমৎকার|খুব\s+ভালো|পছন্দ\s+হয়েছে)"
]

NEGATED_NEGATIVE_PATTERNS = [
    r"\bnot\s+(?:a\s+)?(?:very\s+)?bad\b",
]

SPELLING_NORMALIZATIONS = {
    "baad": "bad",
    "badd": "bad",
    "goodd": "good",
    "gud": "good",
    "exellent": "excellent",
    "excelent": "excellent",
    "excellant": "excellent",
    "wrost": "worst",
    "disapointed": "disappointed",
    "dissapointed": "disappointed",
}

CURRENT_SENTIMENT_VERSION = 2

def normalize_text(text):
    normalized = str(text).lower()
    normalized = re.sub(r"([a-z])\1{2,}", r"\1\1", normalized)
    return re.sub(
        r"\b[\w']+\b",
        lambda match: SPELLING_NORMALIZATIONS.get(match.group(0), match.group(0)),
        normalized,
    )

def rule_predict(clean_text):
    for pat in NEGATED_NEGATIVE_PATTERNS:
        if re.search(pat, clean_text):
            return 1
    # 1. Negative rules take precedence (e.g. "oto beshi bala nay", "bhalo na")
    for pat in NEGATIVE_PATTERNS:
        if re.search(pat, clean_text):
            return 0
    # 2. Neutral rules (e.g. "seems okay okay", "motamoti")
    for pat in NEUTRAL_PATTERNS:
        if re.search(pat, clean_text):
            return 2
    # 3. Positive rules (e.g. "khub bhalo", "darun")
    for pat in POSITIVE_PATTERNS:
        if re.search(pat, clean_text):
            return 1
    return None

def sentiment_from_rating(rating):
    try:
        score = float(rating)
    except (TypeError, ValueError):
        return 2
    return 1 if score >= 4 else (0 if score <= 2 else 2)

def train_model():
    global vectorizer, model
    try:
        csv_path = os.path.join(os.path.dirname(__file__), 'product_reviews.csv')
        df = pd.read_csv(csv_path)

        df = df.dropna(subset=['Text', 'Label'])
        # Map Label column: Positive=1, Negative=0, Neutral=2
        df['sentiment'] = df['Label'].str.strip().map(
            {'Positive': 1, 'Negative': 0, 'Neutral': 2}
        ).fillna(2).astype(int)

        # Do not use English stop_words so negation words like 'not' / 'no' are retained
        vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, lowercase=True)
        X = vectorizer.fit_transform(df['Text'].map(normalize_text))
        y = df['sentiment']
        
        model = LogisticRegression(max_iter=1000, C=2.0)
        model.fit(X, y)
        print("Model trained successfully with {} samples.".format(len(df)))

    except Exception as e:
        print("Error training model:", e)

# Train model at startup
train_model()

@app.route('/predict', methods=['POST'])
def predict():
    data = request.get_json()
    if not data or 'text' not in data:
        return jsonify({'error': 'No text provided'}), 400
        
    text = str(data['text']).strip()
    clean_text = normalize_text(text)
    
    try:
        # Rule check first for Banglish/Bangla/Negations
        rule_res = rule_predict(clean_text)
        if rule_res is not None:
            return jsonify({'sentiment': rule_res}), 200

        # ML Model prediction fallback
        if model is not None and vectorizer is not None:
            X_new = vectorizer.transform([clean_text])
            prediction = model.predict(X_new)[0]
            return jsonify({'sentiment': int(prediction)}), 200
        else:
            return jsonify({'sentiment': sentiment_from_rating(data.get('rating'))}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    app.run(port=5001, debug=True)
