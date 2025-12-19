// ==============================================================
// MODERATION MIDDLEWARE
// This middleware runs BEFORE saving posts/comments to database
// It checks content with AI and decides what to do
// ==============================================================

const aiModerationService = require('../services/aiModerationService');
const mysql = require('mysql2');

// Database connection (same config as server.js)
const db = mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "semma@2004",
    database: process.env.DB_NAME || "socialapp",
});

// ==============================================================
// MAIN MIDDLEWARE FUNCTION
// ==============================================================
const moderationMiddleware = async (req, res, next) => {
    try {
        console.log('\n🛡️ Moderation middleware activated!');

        // Check if moderation is enabled in environment variables
        const moderationEnabled = process.env.MODERATION_ENABLED !== 'false';

        if (!moderationEnabled) {
            console.log('⚠️ Moderation is disabled - skipping check');
            return next();
        }

        // Get the text content to check
        const { title, content } = req.body;

        // For posts: combine title + content
        // For comments: just content
        let textToCheck = '';

        if (title && content) {
            // This is a post
            textToCheck = `${title} ${content}`;
        } else if (content) {
            // This is a comment
            textToCheck = content;
        } else {
            // No content to moderate
            console.log('⚠️ No content to moderate - skipping');
            return next();
        }

        // Trim whitespace
        textToCheck = textToCheck.trim();

        if (!textToCheck) {
            console.log('⚠️ Empty content - skipping moderation');
            return next();
        }

        console.log(`📝 Content to check: "${textToCheck.substring(0, 50)}..."`);

        // ===== RUN AI MODERATION =====
        const moderationResult = await aiModerationService.moderatePost(textToCheck);

        // ===== SAVE MODERATION RESULT TO REQUEST =====
        // This will be used by the route handler to save to database
        req.moderationResult = moderationResult;

        // ===== DECIDE WHAT TO DO BASED ON AI RESULT =====

        if (moderationResult.action === 'reject') {
            // ❌ REJECT: Don't allow posting at all
            console.log('❌ Content REJECTED due to violations');

            // Log this violation
            await logViolation(req, moderationResult, 'rejected');

            // Send error response to user
            return res.status(400).json({
                success: false,
                message: '⚠️ Your content violates our community guidelines and cannot be posted.',
                violations: moderationResult.moderation.flaggedCategories,
                severity: moderationResult.moderation.severity
            });
        }
        else if (moderationResult.action === 'auto_hide') {
            // ⚠️ AUTO-HIDE: Allow posting but hide from public feed
            console.log('⚠️ Content will be AUTO-HIDDEN');

            req.body.is_hidden = true;
            req.body.moderation_status = 'flagged';

            await logViolation(req, moderationResult, 'auto_hidden');
        }
        else if (moderationResult.action === 'flag_for_review') {
            // 🚩 FLAG: Allow posting but flag for admin review
            console.log('🚩 Content FLAGGED for admin review');

            req.body.moderation_status = 'flagged';

            await logViolation(req, moderationResult, 'flagged_for_review');
        }
        else {
            // ✅ APPROVE: Content is safe
            console.log('✅ Content APPROVED');
            req.body.moderation_status = 'approved';
        }

        // Continue to the actual route handler (create post/comment)
        console.log('✨ Moderation middleware complete - passing to route handler\n');
        next();

    } catch (error) {
        console.error('❌ Error in moderation middleware:', error);

        // On error, allow content through but log the error
        // This prevents the app from breaking if AI API is down
        req.moderationResult = null;
        next();
    }
};

// ==============================================================
// HELPER FUNCTION: Log violations to database
// ==============================================================
async function logViolation(req, moderationResult, actionTaken) {
    try {
        const userId = req.user.user_id;
        const contentType = req.path.includes('create-post') ? 'post' : 'comment';

        // Save to moderation_logs table
        const sql = `
            INSERT INTO moderation_logs
            (content_type, user_id, moderation_result, action_taken, content_id)
            VALUES (?, ?, ?, ?, ?)
        `;

        await db.promise().query(sql, [
            contentType,
            userId,
            JSON.stringify(moderationResult),  // Save full AI response as JSON
            actionTaken,
            0  // We don't have content_id yet (will be updated later if needed)
        ]);

        console.log(`📊 Logged ${actionTaken} action to moderation_logs`);

    } catch (error) {
        console.error('❌ Error logging violation:', error.message);
        // Don't throw error - logging failure shouldn't stop the request
    }
}

module.exports = moderationMiddleware;
