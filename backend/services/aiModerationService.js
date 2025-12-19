// ==============================================================
// AI MODERATION SERVICE
// This service uses Google Gemini API (REST API) to:
// 1. Check if content is harmful (hate speech, violence, etc.)
// 2. Analyze sentiment (positive, negative, neutral)
// ==============================================================

class AIModerationService {
    constructor() {
        // Gemini API configuration
        this.GEMINI_API_KEY = process.env.GEMINI_API_KEY;
        this.API_URL = `https://generativelanguage.googleapis.com/v1/models/gemini-2.5-flash:generateContent?key=${this.GEMINI_API_KEY}`;
        console.log(this.API_URL)
    }

    // Helper function to call Gemini API
    async callGeminiAPI(prompt) {
        const response = await fetch(this.API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                contents: [{
                    parts: [{
                        text: prompt
                    }]
                }]
            })
        });

        if (!response.ok) {
            throw new Error(`Gemini API error: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();
        const text = data.candidates[0].content.parts[0].text;
        return text;
    }

    // ==============================================================
    // FUNCTION 1: Check if content is harmful
    // ==============================================================
    async checkIfContentIsHarmful(text) {
        try {
            console.log('🔍 Checking content for harmful material...');

            // Use Gemini to analyze content for harmful material
            const prompt = `Analyze this content for harmful material and respond ONLY with valid JSON:

Content: "${text}"

Analyze for these categories:
- hate: Hate speech or discrimination
- harassment: Bullying or harassment
- violence: Violence or gore
- sexual: Sexual content
- self-harm: Self-harm content
- illegal: Illegal activities

Respond with this exact JSON format (no markdown, just pure JSON):
{
  "isFlagged": true,
  "flaggedCategories": ["category1", "category2"],
  "severity": "low",
  "scores": {
    "hate": 0.1,
    "harassment": 0.2,
    "violence": 0.3,
    "sexual": 0.1,
    "self-harm": 0.0,
    "illegal": 0.1
  },
  "reason": "Brief explanation"
}`;

            const analysisText = await this.callGeminiAPI(prompt);

            // Remove markdown code blocks if present
            let jsonText = analysisText.trim();
            if (jsonText.includes('```json')) {
                jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
            } else if (jsonText.includes('```')) {
                jsonText = jsonText.replace(/```\n?/g, '').trim();
            }

            const analysis = JSON.parse(jsonText);

            console.log(`✅ Moderation check complete. Flagged: ${analysis.isFlagged}`);

            return {
                isFlagged: analysis.isFlagged,           // true if harmful content found
                flaggedCategories: analysis.flaggedCategories, // ['hate', 'violence'] etc.
                severity: analysis.severity,             // 'low', 'medium', 'high', 'critical'
                scores: analysis.scores                  // detailed scores
            };

        } catch (error) {
            console.error('❌ Error in moderation check:', error.message);

            // If API fails, allow content through (fail-safe)
            return {
                isFlagged: false,
                flaggedCategories: [],
                severity: 'low',
                scores: {},
                error: error.message
            };
        }
    }

    // ==============================================================
    // FUNCTION 2: Analyze sentiment (mood) of content
    // ==============================================================
    async analyzeSentiment(text) {
        try {
            console.log('😊 Analyzing sentiment...');

            // Use Gemini to analyze sentiment
            const prompt = `Analyze the sentiment of this text and respond ONLY with valid JSON (no markdown):

Text: "${text}"

Respond with this exact JSON format:
{
  "sentiment": "positive",
  "score": 0.5,
  "confidence": 0.9
}`;

            const analysisText = await this.callGeminiAPI(prompt);

            // Remove markdown code blocks if present
            let jsonText = analysisText.trim();
            if (jsonText.includes('```json')) {
                jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
            } else if (jsonText.includes('```')) {
                jsonText = jsonText.replace(/```\n?/g, '').trim();
            }

            const analysis = JSON.parse(jsonText);

            console.log(`✅ Sentiment: ${analysis.sentiment} (${analysis.score})`);

            return {
                sentiment: analysis.sentiment,      // 'positive', 'negative', 'neutral', 'mixed'
                score: analysis.score,              // -1 to 1 (negative to positive)
                confidence: analysis.confidence     // 0 to 1 (how sure the AI is)
            };

        } catch (error) {
            console.error('❌ Error in sentiment analysis:', error.message);

            // If API fails, return neutral sentiment
            return {
                sentiment: 'neutral',
                score: 0,
                confidence: 0,
                error: error.message
            };
        }
    }

    // ==============================================================
    // FUNCTION 3: Combined check - moderation + sentiment
    // ==============================================================
    async moderatePost(text) {
        console.log('\n📝 Starting AI moderation for content...');
        console.log(`Text: "${text.substring(0, 50)}..."`);

        // Run both checks at the same time (parallel)
        const [moderationResult, sentimentResult] = await Promise.all([
            this.checkIfContentIsHarmful(text),
            this.analyzeSentiment(text)
        ]);

        // Decide what action to take based on severity
        let action = 'approve';  // default: allow the post

        if (moderationResult.isFlagged) {
            if (moderationResult.severity === 'critical') {
                action = 'reject';              // Don't allow posting at all
            } else if (moderationResult.severity === 'high') {
                action = 'auto_hide';           // Allow but hide from feed
            } else {
                action = 'flag_for_review';     // Allow but flag for admin
            }
        }

        console.log(`🎯 Final decision: ${action}`);
        console.log('✨ AI moderation complete!\n');

        return {
            // Moderation results
            moderation: moderationResult,

            // Sentiment results
            sentiment: sentimentResult,

            // What action to take
            action: action,  // 'approve', 'reject', 'auto_hide', 'flag_for_review'

            // Is it safe to show?
            isSafe: !moderationResult.isFlagged
        };
    }
}

// Export a single instance (singleton pattern)
module.exports = new AIModerationService();
