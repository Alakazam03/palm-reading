/**
 * Palm Reading SaaS - Backend Server
 * 
 * This Express server handles:
 * 1. Serving static frontend files (HTML, CSS, JS)
 * 2. API endpoint for palm reading analysis
 * 3. Integration with OpenAI ChatGPT Vision API
 * 4. Rate limiting to control costs
 * 5. CORS configuration for frontend requests
 * 
 * Key Concepts:
 * - Express.js: Web framework for Node.js
 * - Middleware: Functions that process requests before they reach routes
 * - CORS: Cross-Origin Resource Sharing (allows frontend to call backend)
 * - Environment Variables: Secure way to store API keys
 * - Rate Limiting: Prevents abuse and controls API costs
 */

// Import required modules
const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config(); // Load environment variables from .env file

// Import OpenAI SDK
const OpenAI = require('openai');

// ============================================================================
// SERVER SETUP
// ============================================================================

// Create Express application instance
// Express is a minimal web framework that makes it easy to create APIs
const app = express();

// Get port from environment variable or default to 3000
// Environment variables allow configuration without changing code
const PORT = process.env.PORT || 3000;

// ============================================================================
// MIDDLEWARE CONFIGURATION
// ============================================================================

/**
 * CORS (Cross-Origin Resource Sharing) Middleware
 * 
 * Why we need this:
 * - Browsers block requests from one domain to another by default (same-origin policy)
 * - Our frontend (e.g., localhost:3000) needs to call our backend API
 * - CORS allows the backend to specify which origins can make requests
 * 
 * In production, you'd want to restrict this to your actual domain
 */
app.use(cors({
  origin: '*', // Allow all origins (for development)
  // In production, use: origin: 'https://yourdomain.com'
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type']
}));

/**
 * Body Parser Middleware
 * 
 * Express needs middleware to parse JSON request bodies
 * This allows us to read data sent from the frontend
 */
app.use(express.json({ limit: '10mb' })); // Limit to 10MB for image data

/**
 * Static File Middleware
 * 
 * Serves static files (HTML, CSS, JS) from the 'public' directory
 * This means files in /public can be accessed directly via URL
 * Example: /index.html serves public/index.html
 */
app.use(express.static(path.join(__dirname, 'public')));

// ============================================================================
// RATE LIMITING
// ============================================================================

/**
 * Simple In-Memory Rate Limiter
 * 
 * Why rate limiting?
 * - Prevents abuse (someone spamming requests)
 * - Controls API costs (ChatGPT API charges per request)
 * - Protects server resources
 * 
 * How it works:
 * - Stores IP addresses and their request timestamps in memory
 * - Allows 1 request per minute per IP address
 * - In production, you'd use Redis or a database for distributed systems
 * 
 * Trade-off: In-memory storage is simple but resets on server restart
 * For production with multiple servers, use Redis or a database
 */
const rateLimitStore = new Map(); // Store: IP -> [timestamp1, timestamp2, ...]
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute in milliseconds
const RATE_LIMIT_MAX_REQUESTS = 1; // Max requests per window

/**
 * Rate Limiting Middleware Function
 * 
 * This function checks if an IP has exceeded the rate limit
 * If yes, it returns an error; if no, it allows the request to continue
 */
function rateLimiter(req, res, next) {
  const clientIP = req.ip || req.connection.remoteAddress;
  const now = Date.now();
  
  // Get existing requests for this IP
  let requests = rateLimitStore.get(clientIP) || [];
  
  // Remove requests older than the time window (cleanup)
  requests = requests.filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW);
  
  // Check if limit exceeded
  if (requests.length >= RATE_LIMIT_MAX_REQUESTS) {
    return res.status(429).json({
      error: 'Rate limit exceeded',
      message: 'Please wait a minute before requesting another reading.',
      retryAfter: Math.ceil((requests[0] + RATE_LIMIT_WINDOW - now) / 1000)
    });
  }
  
  // Add current request timestamp
  requests.push(now);
  rateLimitStore.set(clientIP, requests);
  
  // Continue to next middleware/route handler
  next();
}

// ============================================================================
// OPENAI CLIENT SETUP
// ============================================================================

/**
 * Initialize OpenAI Client
 * 
 * The OpenAI SDK provides a client to interact with their API
 * We use environment variables to store the API key securely
 * 
 * Why environment variables?
 * - API keys are sensitive and should never be in code
 * - Different environments (dev/prod) can use different keys
 * - .env file is in .gitignore, so keys aren't committed to git
 */
if (!process.env.OPENAI_API_KEY) {
  console.error('ERROR: OPENAI_API_KEY environment variable is not set!');
  console.error('Please create a .env file with your OpenAI API key.');
  process.exit(1); // Exit if no API key (server can't work without it)
}

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

// Get model from environment or default to cheaper option
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Validate Request Data
 * 
 * Input validation is crucial for security and reliability
 * We check that:
 * 1. Both images are provided
 * 2. Images are valid base64 strings
 * 3. Images aren't too large (to control API costs)
 */
function validateRequest(req, res, next) {
  const { leftHand, rightHand } = req.body;
  
  // Check if both images are provided
  if (!leftHand || !rightHand) {
    return res.status(400).json({
      error: 'Missing images',
      message: 'Please provide both left and right hand images.'
    });
  }
  
  // Validate base64 format (basic check)
  // Base64 strings should start with "data:image/..." or be valid base64
  const base64Regex = /^data:image\/(jpeg|jpg|png|webp);base64,/;
  if (!base64Regex.test(leftHand) || !base64Regex.test(rightHand)) {
    return res.status(400).json({
      error: 'Invalid image format',
      message: 'Images must be in JPEG, PNG, or WebP format.'
    });
  }
  
  // Check image size (base64 is ~33% larger than binary)
  // Limit to ~5MB per image to control API costs
  const maxSize = 5 * 1024 * 1024; // 5MB in bytes
  if (leftHand.length > maxSize || rightHand.length > maxSize) {
    return res.status(400).json({
      error: 'Image too large',
      message: 'Each image must be less than 5MB. Please compress your images.'
    });
  }
  
  // All validation passed, continue to next handler
  next();
}

/**
 * Call ChatGPT API for Palm Reading Analysis
 * 
 * This is the core function that:
 * 1. Prepares the prompt for palmistry analysis
 * 2. Formats images for the Vision API
 * 3. Calls OpenAI API
 * 4. Parses and structures the response
 * 
 * Async/await pattern:
 * - API calls are asynchronous (they take time)
 * - await pauses execution until the promise resolves
 * - try/catch handles errors gracefully
 */
async function callChatGPT(leftHandImage, rightHandImage) {
  try {
    // Construct the prompt for palmistry analysis
    // Prompt engineering is crucial - better prompts = better results
    const prompt = `You are an expert palm reader. Analyze the provided images of the left and right hands.

Please provide a detailed palmistry reading in the following structured format:

1. **Personality Traits**: Analyze the hand shape, finger lengths, and overall structure to reveal personality characteristics.

2. **Life Path & Career**: Examine the life line, fate line, and mounts to provide insights about career, life journey, and professional path.

3. **Relationships & Love**: Analyze the heart line, relationship lines, and relevant mounts to provide insights about love life, relationships, and emotional connections.

4. **Health & Wellness**: Review the life line, health line, and hand color/texture to provide insights about physical health and vitality.

5. **Future Insights**: Based on the lines, mounts, and overall palm structure, provide general insights about potential future developments and opportunities.

Please be mystical yet professional in your tone. Provide specific observations about the palm lines, mounts, and shapes you can see in the images. Format your response clearly with the five sections above.`;

    // Call OpenAI Vision API
    // The Vision API can analyze images along with text prompts
    const response = await openai.chat.completions.create({
      model: OPENAI_MODEL, // Use model from environment variable
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: prompt
            },
            {
              type: 'image_url',
              image_url: {
                url: leftHandImage, // Base64 image data
                detail: 'high' // Use 'high' for better analysis, 'low' for faster/cheaper
              }
            },
            {
              type: 'image_url',
              image_url: {
                url: rightHandImage,
                detail: 'high'
              }
            }
          ]
        }
      ],
      max_tokens: 2000, // Maximum length of response
      temperature: 0.7 // Creativity level (0-1, lower = more focused)
    });

    // Extract the reading text from the response
    const readingText = response.choices[0].message.content;

    // Parse the structured response into categories
    // The AI should return text with our requested sections
    const parsedReading = parseReadingResponse(readingText);

    return parsedReading;
  } catch (error) {
    // Handle different types of errors
    console.error('OpenAI API Error:', error);
    
    if (error.status === 401) {
      throw new Error('Invalid API key. Please check your OPENAI_API_KEY.');
    } else if (error.status === 429) {
      throw new Error('API rate limit exceeded. Please try again later.');
    } else if (error.status === 500) {
      throw new Error('OpenAI service error. Please try again later.');
    } else {
      throw new Error(`API error: ${error.message}`);
    }
  }
}

/**
 * Parse Reading Response into Structured Format
 * 
 * The ChatGPT response is text, but we want structured JSON
 * This function extracts the different sections from the text
 * 
 * Improved parsing strategy:
 * - Looks for numbered section markers (1., 2., 3., etc.) as requested in prompt
 * - Searches for section headers with markdown formatting (**text**)
 * - Uses more specific patterns to avoid false matches from keywords in content
 * - Handles various formats the AI might use
 */
function parseReadingResponse(text) {
  // Initialize default structure
  const reading = {
    personality: '',
    career: '',
    relationships: '',
    health: '',
    future: ''
  };

  /**
   * Section definitions with robust matching patterns
   * Each section has:
   * - key: Property name in the reading object
   * - number: Expected section number (1-5)
   * - headers: Array of possible header formats to search for
   *   These are more specific than generic keywords to avoid false matches
   */
  const sections = [
    { 
      key: 'personality', 
      number: 1,
      headers: [
        /1\.\s*\*\*personality\s+traits?\*\*/i,
        /\*\*personality\s+traits?\*\*/i,
        /^personality\s+traits?:/im,
        /personality\s+traits?:/i
      ]
    },
    { 
      key: 'career', 
      number: 2,
      headers: [
        /2\.\s*\*\*life\s+path\s+[&]?\s+career\*\*/i,
        /\*\*life\s+path\s+[&]?\s+career\*\*/i,
        /^life\s+path\s+[&]?\s+career:/im,
        /life\s+path\s+[&]?\s+career:/i
      ]
    },
    { 
      key: 'relationships', 
      number: 3,
      headers: [
        /3\.\s*\*\*relationships?\s+[&]?\s+love\*\*/i,
        /\*\*relationships?\s+[&]?\s+love\*\*/i,
        /^relationships?\s+[&]?\s+love:/im,
        /relationships?\s+[&]?\s+love:/i
      ]
    },
    { 
      key: 'health', 
      number: 4,
      headers: [
        /4\.\s*\*\*health\s+[&]?\s+wellness\*\*/i,
        /\*\*health\s+[&]?\s+wellness\*\*/i,
        /^health\s+[&]?\s+wellness:/im,
        /health\s+[&]?\s+wellness:/i
      ]
    },
    { 
      key: 'future', 
      number: 5,
      headers: [
        /5\.\s*\*\*future\s+insights?\*\*/i,
        /\*\*future\s+insights?\*\*/i,
        /^future\s+insights?:/im,
        /future\s+insights?:/i
      ]
    }
  ];

  /**
   * Find all section boundaries in the text
   * This creates an array of {section, index} pairs sorted by position
   */
  const sectionBoundaries = [];
  
  sections.forEach(section => {
    // Try each header pattern for this section
    for (const headerPattern of section.headers) {
      const match = text.match(headerPattern);
      if (match) {
        // Found a match - record the index where this section starts
        const index = match.index;
        sectionBoundaries.push({
          section: section,
          index: index,
          matchLength: match[0].length
        });
        break; // Use first matching pattern
      }
    }
  });

  // Sort boundaries by position in text (top to bottom)
  sectionBoundaries.sort((a, b) => a.index - b.index);

  /**
   * Extract content for each section
   * For each section boundary found:
   * 1. Start after the header text
   * 2. End at the next section boundary (or end of text)
   */
  for (let i = 0; i < sectionBoundaries.length; i++) {
    const boundary = sectionBoundaries[i];
    const section = boundary.section;
    
    // Calculate start position (after the header)
    const startIndex = boundary.index + boundary.matchLength;
    
    // Calculate end position (start of next section, or end of text)
    let endIndex = text.length;
    if (i < sectionBoundaries.length - 1) {
      // There's a next section - end before it starts
      endIndex = sectionBoundaries[i + 1].index;
    }
    
    // Extract and clean the section content
    let content = text.substring(startIndex, endIndex).trim();
    
    // Remove any leading colons, dashes, or whitespace
    content = content.replace(/^[:-\s]+/, '');
    
    // Remove any trailing section markers that might have been included
    content = content.replace(/\n\s*\d+\.\s*\*\*.*?\*\*\s*$/i, '');
    
    if (content) {
      reading[section.key] = content;
    }
  }

  /**
   * Fallback: If no sections were found using structured format,
   * try to split by common delimiters or return full text
   */
  if (!reading.personality && !reading.career && !reading.relationships && 
      !reading.health && !reading.future) {
    // No structured sections found - return full text in personality section
    // This ensures users always get a response even if parsing fails
    reading.personality = text.trim();
  }

  return reading;
}

/**
 * Error Handler Utility
 * 
 * Centralized error handling ensures consistent error responses
 * This makes debugging easier and provides better user experience
 */
function handleError(error, res) {
  console.error('Error:', error);
  
  // Return appropriate error response
  res.status(500).json({
    error: 'Internal server error',
    message: error.message || 'An unexpected error occurred. Please try again.'
  });
}

// ============================================================================
// API ROUTES
// ============================================================================

/**
 * Health Check Endpoint
 * 
 * Useful for monitoring and checking if server is running
 * Not required for functionality, but good practice
 */
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Palm Reading API is running' });
});

/**
 * Main API Endpoint: Palm Reading Analysis
 * 
 * This endpoint:
 * 1. Receives left and right hand images (base64 encoded)
 * 2. Validates the request
 * 3. Calls ChatGPT API for analysis
 * 4. Returns structured reading
 * 
 * Request flow:
 * Client -> Rate Limiter -> Validator -> ChatGPT -> Response
 */
app.post('/api/reading', rateLimiter, validateRequest, async (req, res) => {
  try {
    const { leftHand, rightHand } = req.body;
    
    // Call ChatGPT API for palm reading analysis
    // This is async, so we use await to wait for the result
    const reading = await callChatGPT(leftHand, rightHand);
    
    // Return successful response with reading
    res.json({
      success: true,
      reading: reading
    });
  } catch (error) {
    // Handle errors gracefully
    handleError(error, res);
  }
});

/**
 * Catch-all route for frontend
 * 
 * Serves index.html for any route that doesn't match API endpoints
 * This enables client-side routing if you add it later
 */
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ============================================================================
// START SERVER
// ============================================================================

/**
 * Start the Express server
 * 
 * The server listens on the specified port and handles incoming requests
 * Once started, you can access:
 * - Frontend: http://localhost:3000
 * - API: http://localhost:3000/api/reading
 */
app.listen(PORT, () => {
  console.log(`\n🔮 Palm Reading SaaS Server Running!`);
  console.log(`📍 Frontend: http://localhost:${PORT}`);
  console.log(`🔌 API: http://localhost:${PORT}/api/reading`);
  console.log(`🤖 Model: ${OPENAI_MODEL}`);
  console.log(`\nPress Ctrl+C to stop the server\n`);
});

