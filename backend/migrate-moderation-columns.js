// ==============================================================
// DATABASE MIGRATION SCRIPT
// Adds AI moderation columns to existing posts and comments tables
// ==============================================================

require('dotenv').config();
const mysql = require('mysql2');

const db = mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'semma@2004',
    database: process.env.DB_NAME || 'socialapp',
});

console.log('🔄 Starting database migration...\n');

db.connect((err) => {
    if (err) {
        console.error('❌ Error connecting to database:', err);
        process.exit(1);
    }
    console.log('✅ Connected to MySQL database\n');

    // Migration queries (MySQL doesn't support IF NOT EXISTS for ALTER COLUMN)
    const migrations = [
        {
            name: 'Add moderation_status to posts',
            query: `ALTER TABLE posts
                    ADD COLUMN moderation_status ENUM('pending', 'approved', 'rejected', 'flagged') DEFAULT 'approved'`
        },
        {
            name: 'Add sentiment to posts',
            query: `ALTER TABLE posts
                    ADD COLUMN sentiment VARCHAR(20) DEFAULT 'neutral'`
        },
        {
            name: 'Add sentiment_score to posts',
            query: `ALTER TABLE posts
                    ADD COLUMN sentiment_score DECIMAL(3,2) DEFAULT 0`
        },
        {
            name: 'Add flagged_categories to posts',
            query: `ALTER TABLE posts
                    ADD COLUMN flagged_categories TEXT`
        },
        {
            name: 'Add is_hidden to posts',
            query: `ALTER TABLE posts
                    ADD COLUMN is_hidden BOOLEAN DEFAULT FALSE`
        },
        {
            name: 'Add moderated_at to posts',
            query: `ALTER TABLE posts
                    ADD COLUMN moderated_at TIMESTAMP NULL`
        },
        {
            name: 'Add moderation_score to posts',
            query: `ALTER TABLE posts
                    ADD COLUMN moderation_score TEXT`
        },
        {
            name: 'Add moderation_status to comments',
            query: `ALTER TABLE comments
                    ADD COLUMN moderation_status ENUM('pending', 'approved', 'rejected', 'flagged') DEFAULT 'approved'`
        },
        {
            name: 'Add sentiment to comments',
            query: `ALTER TABLE comments
                    ADD COLUMN sentiment VARCHAR(20) DEFAULT 'neutral'`
        },
        {
            name: 'Add sentiment_score to comments',
            query: `ALTER TABLE comments
                    ADD COLUMN sentiment_score DECIMAL(3,2) DEFAULT 0`
        },
        {
            name: 'Add flagged_categories to comments',
            query: `ALTER TABLE comments
                    ADD COLUMN flagged_categories TEXT`
        },
        {
            name: 'Add is_hidden to comments',
            query: `ALTER TABLE comments
                    ADD COLUMN is_hidden BOOLEAN DEFAULT FALSE`
        },
        {
            name: 'Add moderated_at to comments',
            query: `ALTER TABLE comments
                    ADD COLUMN moderated_at TIMESTAMP NULL`
        }
    ];

    let completed = 0;
    let failed = 0;

    migrations.forEach((migration, index) => {
        db.query(migration.query, (err) => {
            if (err) {
                // Check if error is because column already exists
                if (err.code === 'ER_DUP_FIELDNAME') {
                    console.log(`⚠️  ${migration.name} - Column already exists`);
                } else {
                    console.error(`❌ ${migration.name} - Failed:`, err.message);
                    failed++;
                }
            } else {
                console.log(`✅ ${migration.name} - Success`);
            }

            completed++;

            if (completed === migrations.length) {
                console.log('\n═══════════════════════════════════════════');
                console.log(`Migration complete!`);
                console.log(`Total: ${migrations.length} | Success: ${migrations.length - failed} | Failed: ${failed}`);
                console.log('═══════════════════════════════════════════\n');

                db.end();
                process.exit(failed > 0 ? 1 : 0);
            }
        });
    });
});
