const express = require('express');
const natural = require('natural');
const fs = require('fs');
const csv = require('csv-parser');
const path = require('path');

const app = express();
app.use(express.json());

// Initialize a Logistic Regression classifier
const classifier = new natural.LogisticRegressionClassifier();

// Train model on startup
function trainModel() {
  return new Promise((resolve, reject) => {
    console.log('Loading dataset...');
    const data = [];
    fs.createReadStream(path.join(__dirname, 'product_reviews.csv'))
      .pipe(csv())
      .on('data', (row) => {
        data.push(row);
      })
      .on('end', () => {
        data.forEach((row) => {
          const text = row.text || row.Text || row.review || row.Review || '';
          const sentiment = row.sentiment || row.Sentiment || row.label || row.Label || '';
          
          if (text && sentiment) {
            const cleanSentiment = sentiment.trim().toLowerCase();
            let label = null;
            
            // Map the different label formats
            if (cleanSentiment === '1' || cleanSentiment === 'positive' || cleanSentiment === 'pos') {
              label = 'pos';
            } else if (cleanSentiment === '0' || cleanSentiment === 'negative' || cleanSentiment === 'neg') {
              label = 'neg';
            }
            
            // Note: We ignore 'neutral' for binary classification (Positive vs Negative)
            if (label) {
              classifier.addDocument(text.trim(), label);
            }
          }
        });
        
        console.log('Training model...');
        classifier.train();
        console.log('Model trained successfully!');
        resolve();
      })
      .on('error', (err) => {
        console.error('Failed to load dataset', err);
        reject(err);
      });
  });
}

// Predict endpoint
app.post('/predict', (req, res) => {
  const text = req.body.text;
  if (!text) {
    return res.status(400).json({ error: 'Text is required' });
  }

  try {
    const prediction = classifier.classify(text); // 'pos' or 'neg'
    res.json({ sentiment: prediction === 'pos' ? 1 : 0 });
  } catch (err) {
    console.error('Classification error:', err);
    res.status(500).json({ error: 'Failed to predict sentiment' });
  }
});

const PORT = 5001;
trainModel().then(() => {
  app.listen(PORT, () => {
    console.log(`ML Node Service running on port ${PORT}`);
  });
}).catch(err => {
  console.error("Could not start server:", err);
});
