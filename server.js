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

// Log server initialization
console.log('\n' + '='.repeat(60));
console.log('🚀 INITIALIZING PALM READING SAAS SERVER');
console.log('='.repeat(60));
console.log(`📝 Port: ${PORT}`);
console.log(`📁 Public directory: ${path.join(__dirname, 'public')}`);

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
// Log CORS configuration
console.log('\n📡 CONFIGURING MIDDLEWARE');
console.log('   ✓ CORS: Enabled (allowing all origins for development)');
console.log('   ⚠️  Note: In production, restrict to your domain for security');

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
console.log('   ✓ Body Parser: JSON parsing enabled (10MB limit for images)');
app.use(express.json({ limit: '10mb' })); // Limit to 10MB for image data

/**
 * Static File Middleware
 * 
 * Serves static files (HTML, CSS, JS) from the 'public' directory
 * This means files in /public can be accessed directly via URL
 * Example: /index.html serves public/index.html
 */
console.log('   ✓ Static Files: Serving from /public directory');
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
// Log rate limiting configuration
console.log('\n🛡️  CONFIGURING RATE LIMITING');
console.log(`   ✓ Rate limit: ${RATE_LIMIT_MAX_REQUESTS} request(s) per ${RATE_LIMIT_WINDOW / 1000} second(s)`);
console.log('   ✓ Storage: In-memory (resets on server restart)');
console.log('   ⚠️  Note: For production with multiple servers, use Redis');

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
  
  console.log(`\n🛡️  RATE LIMITING CHECK`);
  console.log(`   📍 Client IP: ${clientIP}`);
  
  // Get existing requests for this IP
  let requests = rateLimitStore.get(clientIP) || [];
  console.log(`   📊 Previous requests from this IP: ${requests.length}`);
  
  // Remove requests older than the time window (cleanup)
  const beforeCleanup = requests.length;
  requests = requests.filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW);
  const afterCleanup = requests.length;
  
  if (beforeCleanup !== afterCleanup) {
    console.log(`   🧹 Cleaned up ${beforeCleanup - afterCleanup} old request(s)`);
  }
  
  // Check if limit exceeded
  if (requests.length >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfter = Math.ceil((requests[0] + RATE_LIMIT_WINDOW - now) / 1000);
    console.log(`   ❌ Rate limit EXCEEDED! Must wait ${retryAfter} second(s)`);
    return res.status(429).json({
      error: 'Rate limit exceeded',
      message: 'Please wait a minute before requesting another reading.',
      retryAfter: retryAfter
    });
  }
  
  // Add current request timestamp
  requests.push(now);
  rateLimitStore.set(clientIP, requests);
  console.log(`   ✅ Rate limit OK - Request allowed (${requests.length}/${RATE_LIMIT_MAX_REQUESTS} in window)`);
  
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
console.log('\n🤖 CONFIGURING OPENAI CLIENT');

if (!process.env.OPENAI_API_KEY) {
  console.error('❌ ERROR: OPENAI_API_KEY environment variable is not set!');
  console.error('   Please create a .env file with your OpenAI API key.');
  console.error('   Get your key from: https://platform.openai.com/api-keys');
  process.exit(1); // Exit if no API key (server can't work without it)
}

console.log('   ✓ API Key: Found (hidden for security)');
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

// Get model from environment or default to cheaper option
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
console.log(`   ✓ Model: ${OPENAI_MODEL}`);
if (OPENAI_MODEL === 'gpt-4o-mini') {
  console.log('   💰 Cost: ~$0.001 per image (cost-effective)');
} else {
  console.log('   💰 Cost: ~$0.01-0.03 per image (more accurate)');
}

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
  console.log('\n✅ VALIDATING REQUEST');
  
  const { leftHand, rightHand } = req.body;
  
  // Check if both images are provided
  console.log('   Step 1: Checking if images are provided...');
  if (!leftHand || !rightHand) {
    console.log('   ❌ Validation FAILED: Missing images');
    return res.status(400).json({
      error: 'Missing images',
      message: 'Please provide both left and right hand images.'
    });
  }
  console.log('   ✓ Both images present in request body');
  
  // Validate base64 format (basic check)
  // Base64 strings should start with "data:image/..." or be valid base64
  console.log('   Step 2: Validating image format (base64)...');
  const base64Regex = /^data:image\/(jpeg|jpg|png|webp);base64,/;
  const leftFormat = base64Regex.test(leftHand);
  const rightFormat = base64Regex.test(rightHand);
  
  if (!leftFormat || !rightFormat) {
    console.log(`   ❌ Validation FAILED: Invalid format (left: ${leftFormat}, right: ${rightFormat})`);
    return res.status(400).json({
      error: 'Invalid image format',
      message: 'Images must be in JPEG, PNG, or WebP format.'
    });
  }
  
  // Extract image type from base64 string
  const leftType = leftHand.match(/^data:image\/(\w+);base64,/)?.[1] || 'unknown';
  const rightType = rightHand.match(/^data:image\/(\w+);base64,/)?.[1] || 'unknown';
  console.log(`   ✓ Format valid - Left: ${leftType}, Right: ${rightType}`);
  
  // Check image size (base64 is ~33% larger than binary)
  // Limit to ~5MB per image to control API costs
  console.log('   Step 3: Checking image sizes...');
  const maxSize = 5 * 1024 * 1024; // 5MB in bytes
  const leftSize = Math.round(leftHand.length / 1024); // KB
  const rightSize = Math.round(rightHand.length / 1024); // KB
  
  console.log(`   📏 Left hand: ${leftSize}KB, Right hand: ${rightSize}KB`);
  
  if (leftHand.length > maxSize || rightHand.length > maxSize) {
    console.log(`   ❌ Validation FAILED: Image too large (max: ${maxSize / 1024 / 1024}MB)`);
    return res.status(400).json({
      error: 'Image too large',
      message: 'Each image must be less than 5MB. Please compress your images.'
    });
  }
  console.log('   ✓ Image sizes within limit');
  
  // All validation passed, continue to next handler
  console.log('   ✅ All validation checks passed!');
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
    console.log('\n🤖 CALLING OPENAI CHATGPT API');
    console.log('   📝 Preparing prompt for palmistry analysis...');
    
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

    console.log(`   ✓ Prompt prepared (${prompt.length} characters)`);
    console.log(`   📤 Sending request to OpenAI API...`);
    console.log(`   📊 Request details:`);
    console.log(`      - Model: ${OPENAI_MODEL}`);
    console.log(`      - Images: 2 (left + right hand)`);
    console.log(`      - Max tokens: 2000`);
    console.log(`      - Temperature: 0.7`);
    
    const requestStartTime = Date.now();
    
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

    const requestDuration = Date.now() - requestStartTime;
    console.log(`   ✅ API Response received (${requestDuration}ms)`);
    
    // Extract the reading text from the response
    const readingText = response.choices[0].message.content;
    const readingLength = readingText.length;
    const tokenUsage = response.usage;
    
    console.log(`   📊 Response statistics:`);
    console.log(`      - Response length: ${readingLength} characters`);
    if (tokenUsage) {
      console.log(`      - Tokens used: ${tokenUsage.total_tokens} (prompt: ${tokenUsage.prompt_tokens}, completion: ${tokenUsage.completion_tokens})`);
      if (OPENAI_MODEL === 'gpt-4o-mini') {
        const estimatedCost = (tokenUsage.total_tokens / 1000) * 0.00015; // Approximate cost
        console.log(`      - Estimated cost: ~$${estimatedCost.toFixed(6)}`);
      }
    }
    
    console.log(`   🔍 Parsing response into structured format...`);
    
    // Parse the structured response into categories
    // The AI should return text with our requested sections
    const parsedReading = parseReadingResponse(readingText);
    
    // Log parsing results
    const sectionsFound = Object.values(parsedReading).filter(s => s && s.trim()).length;
    console.log(`   ✓ Parsing complete: ${sectionsFound}/5 sections extracted`);
    Object.keys(parsedReading).forEach(key => {
      if (parsedReading[key] && parsedReading[key].trim()) {
        console.log(`      - ${key}: ${parsedReading[key].length} characters`);
      }
    });

    return parsedReading;
  } catch (error) {
    // Handle different types of errors
    console.error('\n❌ OPENAI API ERROR');
    console.error('   Error type:', error.constructor.name);
    console.error('   Error message:', error.message);
    console.error('   Error details:', {
      status: error.status,
      statusText: error.statusText,
      code: error.code,
      response: error.response ? 'Present' : 'Not present'
    });
    
    if (error.response) {
      console.error('   Response status:', error.response.status);
      console.error('   Response data:', JSON.stringify(error.response.data, null, 2));
    }
    
    if (error.status === 401) {
      throw new Error('Invalid API key. Please check your OPENAI_API_KEY.');
    } else if (error.status === 429) {
      throw new Error('API rate limit exceeded. Please try again later.');
    } else if (error.status === 500) {
      throw new Error('OpenAI service error. Please try again later.');
    } else if (error.message && error.message.includes('image')) {
      throw new Error('Image format error. Please ensure images are valid JPEG, PNG, or WebP files.');
    } else {
      throw new Error(`API error: ${error.message || 'Unknown error occurred'}`);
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
  console.log(`   🔍 Searching for section headers in response...`);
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
        console.log(`      ✓ Found "${section.key}" section at position ${index}`);
        break; // Use first matching pattern
      }
    }
  });

  // Sort boundaries by position in text (top to bottom)
  sectionBoundaries.sort((a, b) => a.index - b.index);
  console.log(`   📊 Found ${sectionBoundaries.length} section(s) in response`);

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
      console.log(`      ✓ Extracted "${section.key}": ${content.length} characters`);
    } else {
      console.log(`      ⚠️  Section "${section.key}" found but empty`);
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
  console.log(`\n💚 Health check requested from ${req.ip || req.connection.remoteAddress}`);
  res.json({ 
    status: 'ok', 
    message: 'Palm Reading API is running',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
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
  const requestStartTime = Date.now();
  
  try {
    console.log('\n' + '='.repeat(60));
    console.log('📥 NEW READING REQUEST RECEIVED');
    console.log('='.repeat(60));
    console.log(`   🕐 Timestamp: ${new Date().toISOString()}`);
    console.log(`   📍 IP Address: ${req.ip || req.connection.remoteAddress}`);
    console.log(`   📦 Request body size: ${Math.round(JSON.stringify(req.body).length / 1024)}KB`);
    
    const { leftHand, rightHand } = req.body;
    
    // Log request info for debugging (without logging full base64 data)
    console.log(`   📸 Images received:`);
    console.log(`      - Left hand: ${Math.round(leftHand.length / 1024)}KB`);
    console.log(`      - Right hand: ${Math.round(rightHand.length / 1024)}KB`);
    console.log(`      - Total payload: ${Math.round((leftHand.length + rightHand.length) / 1024)}KB`);
    
    // Call ChatGPT API for palm reading analysis
    // This is async, so we use await to wait for the result
    const reading = await callChatGPT(leftHand, rightHand);
    
    const totalDuration = Date.now() - requestStartTime;
    console.log(`\n✅ REQUEST COMPLETED SUCCESSFULLY`);
    console.log(`   ⏱️  Total processing time: ${totalDuration}ms`);
    console.log(`   📤 Sending response to client...`);
    
    // Return successful response with reading
    res.json({
      success: true,
      reading: reading
    });
    
    console.log(`   ✓ Response sent successfully`);
    console.log('='.repeat(60) + '\n');
  } catch (error) {
    const totalDuration = Date.now() - requestStartTime;
    
    // Handle errors gracefully
    console.error(`\n❌ REQUEST FAILED (after ${totalDuration}ms)`);
    console.error('   Error in /api/reading endpoint:', error.message);
    console.error('='.repeat(60) + '\n');
    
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
  console.log('\n' + '='.repeat(60));
  console.log('🎉 SERVER STARTED SUCCESSFULLY!');
  console.log('='.repeat(60));
  console.log(`📍 Frontend: http://localhost:${PORT}`);
  console.log(`🔌 API Endpoint: http://localhost:${PORT}/api/reading`);
  console.log(`💚 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`🤖 OpenAI Model: ${OPENAI_MODEL}`);
  console.log(`🕐 Started at: ${new Date().toISOString()}`);
  console.log('='.repeat(60));
  console.log('\n📚 LEARNING TIPS:');
  console.log('   - Watch the console logs to see the request flow');
  console.log('   - Each request shows: validation → API call → parsing → response');
  console.log('   - Rate limiting logs show IP tracking and cleanup');
  console.log('   - API logs show token usage and estimated costs');
  console.log('\n💡 Press Ctrl+C to stop the server\n');
});

