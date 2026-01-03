/**
 * Palm Reading SaaS - Frontend JavaScript
 * 
 * This file contains all the client-side logic for the palm reading application.
 * 
 * Key Concepts Used:
 * - DOM Manipulation: Selecting and modifying HTML elements
 * - Event Handling: Responding to user interactions
 * - File API: Reading files from user's device
 * - FileReader API: Converting images to base64
 * - Fetch API: Making HTTP requests to our backend
 * - Async/Await: Handling asynchronous operations
 * - Error Handling: Graceful error management
 * 
 * Learning Path:
 * 1. Start with DOM element selection
 * 2. Understand event listeners
 * 3. Learn File API and FileReader
 * 4. Study async/await and Fetch API
 * 5. Review error handling patterns
 */

// ============================================================================
// DOM ELEMENT SELECTION
// ============================================================================

/**
 * We use document.querySelector/querySelectorAll to select HTML elements
 * These elements are stored in variables so we can manipulate them later
 * 
 * Why store in variables?
 * - Better performance (don't query DOM repeatedly)
 * - Cleaner code
 * - Easier to maintain
 */

// File input elements - where users select images
const leftHandInput = document.getElementById('left-hand-input');
const rightHandInput = document.getElementById('right-hand-input');

// Preview containers - where we show uploaded images
const leftHandPreview = document.getElementById('left-hand-preview');
const rightHandPreview = document.getElementById('right-hand-preview');
const leftHandImage = document.getElementById('left-hand-image');
const rightHandImage = document.getElementById('right-hand-image');

// Upload areas - for drag and drop functionality
const leftHandArea = document.getElementById('left-hand-area');
const rightHandArea = document.getElementById('right-hand-area');

// Submit button - triggers the API call
const submitBtn = document.getElementById('submit-btn');
const submitText = document.getElementById('submit-text');
const submitLoading = document.getElementById('submit-loading');

// Section containers - for showing/hiding different parts of the UI
const uploadSection = document.getElementById('upload-section');
const resultsSection = document.getElementById('results-section');
const errorSection = document.getElementById('error-section');
const readingContent = document.getElementById('reading-content');
const errorMessage = document.getElementById('error-message');

// Store base64 image data (we'll send this to the API)
let leftHandBase64 = null;
let rightHandBase64 = null;

// ============================================================================
// EVENT LISTENERS
// ============================================================================

/**
 * Event listeners "listen" for user actions and execute code when they occur
 * 
 * Common events:
 * - 'change': When file input value changes
 * - 'click': When element is clicked
 * - 'dragover': When dragging over an element
 * - 'drop': When dropping files
 */

// Listen for file selection on left hand input
leftHandInput.addEventListener('change', (event) => {
    handleImageUpload(event.target.files[0], 'left');
});

// Listen for file selection on right hand input
rightHandInput.addEventListener('change', (event) => {
    handleImageUpload(event.target.files[0], 'right');
});

// Submit button click handler
submitBtn.addEventListener('click', handleSubmit);

// ============================================================================
// DRAG AND DROP FUNCTIONALITY
// ============================================================================

/**
 * Drag and drop makes the UI more user-friendly
 * Users can drag images directly onto the upload areas
 * 
 * Events we handle:
 * - dragover: Prevent default to allow drop
 * - dragleave: Remove visual feedback
 * - drop: Handle the dropped files
 */

// Left hand drag and drop
setupDragAndDrop(leftHandArea, leftHandInput, 'left');
// Right hand drag and drop
setupDragAndDrop(rightHandArea, rightHandInput, 'right');

/**
 * Setup drag and drop for an upload area
 * 
 * @param {HTMLElement} area - The upload area element
 * @param {HTMLElement} input - The file input element
 * @param {string} hand - 'left' or 'right'
 */
function setupDragAndDrop(area, input, hand) {
    const label = area.querySelector('label');
    
    // Prevent default drag behaviors
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        area.addEventListener(eventName, preventDefaults, false);
    });
    
    // Highlight drop area when dragging over
    area.addEventListener('dragover', () => {
        label.classList.add('drag-over');
    });
    
    // Remove highlight when leaving
    area.addEventListener('dragleave', () => {
        label.classList.remove('drag-over');
    });
    
    // Handle dropped files
    area.addEventListener('drop', (e) => {
        label.classList.remove('drag-over');
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleImageUpload(files[0], hand);
            // Update the file input so it reflects the dropped file
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(files[0]);
            input.files = dataTransfer.files;
        }
    });
}

/**
 * Prevent default browser behaviors for drag events
 * This allows our custom drag and drop to work
 */
function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
}

// ============================================================================
// IMAGE UPLOAD HANDLING
// ============================================================================

/**
 * Compress Image
 * 
 * Compresses images to reduce file size before sending to API
 * This helps with:
 * - Faster uploads
 * - Lower API costs
 * - Preventing timeout issues
 * 
 * @param {File} file - Original image file
 * @param {number} maxWidth - Maximum width in pixels (default: 1920)
 * @param {number} maxHeight - Maximum height in pixels (default: 1920)
 * @param {number} quality - JPEG quality 0-1 (default: 0.8)
 * @returns {Promise<string>} Base64 encoded compressed image
 */
function compressImage(file, maxWidth = 1920, maxHeight = 1920, quality = 0.8) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        
        reader.onload = (event) => {
            const img = new Image();
            
            img.onload = () => {
                // Calculate new dimensions while maintaining aspect ratio
                let width = img.width;
                let height = img.height;
                
                if (width > maxWidth || height > maxHeight) {
                    if (width > height) {
                        height = (height * maxWidth) / width;
                        width = maxWidth;
                    } else {
                        width = (width * maxHeight) / height;
                        height = maxHeight;
                    }
                }
                
                // Create canvas to resize and compress
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                
                // Convert to base64 with compression
                // Use JPEG format for better compression
                const compressedBase64 = canvas.toDataURL('image/jpeg', quality);
                resolve(compressedBase64);
            };
            
            img.onerror = () => {
                reject(new Error('Failed to load image for compression'));
            };
            
            // Load the image
            img.src = event.target.result;
        };
        
        reader.onerror = () => {
            reject(new Error('Failed to read file'));
        };
        
        reader.readAsDataURL(file);
    });
}

/**
 * Handle Image Upload
 * 
 * This function processes an uploaded image file:
 * 1. Validates the file (type, size)
 * 2. Compresses the image to reduce size
 * 3. Converts it to base64 format (required for API)
 * 4. Displays a preview
 * 5. Enables submit button when both images are ready
 * 
 * @param {File} file - The image file from user's device
 * @param {string} hand - 'left' or 'right'
 */
async function handleImageUpload(file, hand) {
    // Validate file exists
    if (!file) {
        return;
    }
    
    // Validate file type
    // We only accept image formats that browsers can display
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
        showError('Please upload a valid image file (JPEG, PNG, or WebP)');
        return;
    }
    
    // Validate file size (10MB limit before compression)
    // We'll compress it, but still need a reasonable limit
    const maxSize = 10 * 1024 * 1024; // 10MB in bytes
    if (file.size > maxSize) {
        showError('Image is too large. Please use an image smaller than 10MB.');
        return;
    }
    
    try {
        // Show loading indicator for this specific upload
        const previewContainer = hand === 'left' ? leftHandPreview : rightHandPreview;
        previewContainer.innerHTML = '<p class="text-purple-300">Processing image...</p>';
        previewContainer.classList.remove('hidden');
        
        // Compress the image before converting to base64
        // This reduces payload size and prevents API issues
        const compressedBase64 = await compressImage(file);
        
        // Log compression results for debugging
        const originalSize = Math.round(file.size / 1024);
        const compressedSize = Math.round(compressedBase64.length / 1024);
        console.log(`${hand} hand: ${originalSize}KB -> ${compressedSize}KB (compressed)`);
        
        // Store base64 data for API call
        if (hand === 'left') {
            leftHandBase64 = compressedBase64;
            displayImagePreview(leftHandImage, leftHandPreview, compressedBase64);
        } else {
            rightHandBase64 = compressedBase64;
            displayImagePreview(rightHandImage, rightHandPreview, compressedBase64);
        }
        
        // Enable submit button if both images are ready
        checkSubmitButton();
    } catch (error) {
        console.error(`Error processing ${hand} hand image:`, error);
        showError(`Error processing image: ${error.message}. Please try a different image.`);
        
        // Hide the preview on error
        if (hand === 'left') {
            leftHandPreview.classList.add('hidden');
            leftHandBase64 = null;
        } else {
            rightHandPreview.classList.add('hidden');
            rightHandBase64 = null;
        }
        checkSubmitButton();
    }
}

/**
 * Display Image Preview
 * 
 * Shows the uploaded image to the user before submission
 * This provides visual feedback that the upload worked
 * 
 * @param {HTMLElement} imgElement - The <img> element to update
 * @param {HTMLElement} previewContainer - The container to show
 * @param {string} base64Data - Base64 encoded image data
 */
function displayImagePreview(imgElement, previewContainer, base64Data) {
    imgElement.src = base64Data; // Set image source to base64 data
    previewContainer.classList.remove('hidden'); // Show preview
}

/**
 * Remove Image
 * 
 * Allows users to remove an uploaded image and try again
 * This is called from the HTML onclick attribute
 * 
 * @param {string} hand - 'left' or 'right'
 */
function removeImage(hand) {
    if (hand === 'left') {
        leftHandBase64 = null;
        leftHandInput.value = ''; // Clear file input
        leftHandPreview.classList.add('hidden');
    } else {
        rightHandBase64 = null;
        rightHandInput.value = '';
        rightHandPreview.classList.add('hidden');
    }
    
    // Disable submit button if images are removed
    checkSubmitButton();
}

/**
 * Check Submit Button State
 * 
 * Enables submit button only when both images are uploaded
 * This prevents users from submitting incomplete data
 */
function checkSubmitButton() {
    if (leftHandBase64 && rightHandBase64) {
        submitBtn.disabled = false;
    } else {
        submitBtn.disabled = true;
    }
}

// ============================================================================
// API CALL HANDLING
// ============================================================================

/**
 * Handle Form Submission
 * 
 * This is the main function that:
 * 1. Validates both images are present
 * 2. Shows loading state
 * 3. Calls the backend API
 * 4. Displays results or errors
 * 
 * Async/await pattern:
 * - async function can use await
 * - await pauses execution until promise resolves
 * - try/catch handles errors gracefully
 */
async function handleSubmit() {
    // Validate both images are present
    if (!leftHandBase64 || !rightHandBase64) {
        showError('Please upload both left and right hand images.');
        return;
    }
    
    // Show loading state
    setLoadingState(true);
    hideError();
    hideResults();
    
    try {
        // Call the API
        // await pauses here until the API responds
        const reading = await fetchReading(leftHandBase64, rightHandBase64);
        
        // Display the results
        displayReading(reading);
        
    } catch (error) {
        // Handle any errors that occurred
        console.error('Error in handleSubmit:', error);
        const errorMessage = error.message || 'Failed to get reading. Please try again.';
        showError(errorMessage);
    } finally {
        // Always hide loading state, even if there was an error
        setLoadingState(false);
    }
}

/**
 * Fetch Reading from API
 * 
 * This function makes an HTTP POST request to our backend API
 * 
 * Fetch API:
 * - Modern way to make HTTP requests in JavaScript
 * - Returns a Promise (async operation)
 * - We use await to wait for the response
 * 
 * @param {string} leftHandBase64 - Base64 encoded left hand image
 * @param {string} rightHandBase64 - Base64 encoded right hand image
 * @returns {Promise<Object>} The reading data from API
 */
async function fetchReading(leftHandBase64, rightHandBase64) {
    try {
        // Log image sizes for debugging (base64 is ~33% larger than binary)
        const leftSize = Math.round(leftHandBase64.length / 1024); // KB
        const rightSize = Math.round(rightHandBase64.length / 1024); // KB
        console.log(`Sending images - Left: ${leftSize}KB, Right: ${rightSize}KB`);
        
        // Make POST request to our API endpoint
        const response = await fetch('/api/reading', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json', // Tell server we're sending JSON
            },
            body: JSON.stringify({
                leftHand: leftHandBase64,
                rightHand: rightHandBase64
            })
        });
        
        // Check if request was successful before parsing JSON
        // This helps catch network errors and HTTP errors separately
        if (!response.ok) {
            // Try to parse error response
            let errorData;
            try {
                errorData = await response.json();
            } catch (e) {
                // If JSON parsing fails, use status text
                throw new Error(`Server error (${response.status}): ${response.statusText}`);
            }
            throw new Error(errorData.message || errorData.error || `API request failed with status ${response.status}`);
        }
        
        // Parse JSON response
        // response.json() also returns a Promise, so we await it
        const data = await response.json();
        
        // Validate response structure
        if (!data || !data.reading) {
            throw new Error('Invalid response format from server');
        }
        
        // Return the reading data
        return data.reading;
    } catch (error) {
        // Enhanced error logging for debugging
        console.error('Error fetching reading:', error);
        
        // Re-throw with more context if it's a network error
        if (error instanceof TypeError && error.message.includes('fetch')) {
            throw new Error('Network error: Could not connect to server. Please check your connection and try again.');
        }
        
        // Re-throw the error so it can be handled by the caller
        throw error;
    }
}

// ============================================================================
// UI STATE MANAGEMENT
// ============================================================================

/**
 * Set Loading State
 * 
 * Shows/hides loading indicator during API call
 * Provides visual feedback that something is happening
 * 
 * @param {boolean} isLoading - Whether to show loading state
 */
function setLoadingState(isLoading) {
    if (isLoading) {
        submitBtn.disabled = true;
        submitText.classList.add('hidden');
        submitLoading.classList.remove('hidden');
    } else {
        submitBtn.disabled = false;
        submitText.classList.remove('hidden');
        submitLoading.classList.add('hidden');
    }
}

/**
 * Display Reading Results
 * 
 * Takes the reading data from API and displays it in a structured format
 * 
 * @param {Object} reading - The reading object with categories
 */
function displayReading(reading) {
    // Clear previous content
    readingContent.innerHTML = '';
    
    // Define the sections we want to display
    // These match the categories from the API response
    const sections = [
        { key: 'personality', title: '🌟 Personality Traits' },
        { key: 'career', title: '💼 Life Path & Career' },
        { key: 'relationships', title: '💕 Relationships & Love' },
        { key: 'health', title: '🌿 Health & Wellness' },
        { key: 'future', title: '🔮 Future Insights' }
    ];
    
    // Create and append each section
    sections.forEach((section, index) => {
        const content = reading[section.key];
        
        // Only show section if it has content
        if (content && content.trim()) {
            const sectionElement = createReadingSection(section.title, content, index);
            readingContent.appendChild(sectionElement);
        }
    });
    
    // If no sections were created, show a fallback message
    if (readingContent.children.length === 0) {
        readingContent.innerHTML = '<p class="text-purple-200">Reading received, but no structured sections found. Displaying full text.</p>';
        // Try to display any available text
        const fullText = Object.values(reading).join('\n\n');
        if (fullText) {
            const fallbackSection = createReadingSection('Your Reading', fullText, 0);
            readingContent.appendChild(fallbackSection);
        }
    }
    
    // Show results section and hide upload section
    resultsSection.classList.remove('hidden');
    uploadSection.classList.add('hidden');
    
    // Scroll to results
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Create Reading Section Element
 * 
 * Creates a DOM element for a reading section
 * This is a good example of DOM manipulation
 * 
 * @param {string} title - Section title
 * @param {string} content - Section content
 * @param {number} index - Index for animation delay
 * @returns {HTMLElement} The created section element
 */
function createReadingSection(title, content, index) {
    // Create elements using document.createElement
    const section = document.createElement('div');
    section.className = 'reading-section';
    
    // Add animation delay for staggered appearance
    section.style.animationDelay = `${index * 0.1}s`;
    
    // Create title element
    const titleElement = document.createElement('h3');
    titleElement.textContent = title;
    
    // Create content element
    const contentElement = document.createElement('p');
    contentElement.textContent = content;
    
    // Append title and content to section
    section.appendChild(titleElement);
    section.appendChild(contentElement);
    
    return section;
}

/**
 * Show Error Message
 * 
 * Displays error messages to the user
 * Important for user experience - users need to know what went wrong
 * 
 * @param {string} message - Error message to display
 */
function showError(message) {
    errorMessage.textContent = message;
    errorSection.classList.remove('hidden');
    resultsSection.classList.add('hidden');
    uploadSection.classList.add('hidden');
    
    // Scroll to error
    errorSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Hide Error Message
 */
function hideError() {
    errorSection.classList.add('hidden');
}

/**
 * Hide Results
 */
function hideResults() {
    resultsSection.classList.add('hidden');
}

/**
 * Reset Form
 * 
 * Resets the entire form to initial state
 * Allows users to get another reading
 */
function resetForm() {
    // Clear image data
    leftHandBase64 = null;
    rightHandBase64 = null;
    
    // Reset file inputs
    leftHandInput.value = '';
    rightHandInput.value = '';
    
    // Hide previews
    leftHandPreview.classList.add('hidden');
    rightHandPreview.classList.add('hidden');
    
    // Reset UI state
    hideError();
    hideResults();
    uploadSection.classList.remove('hidden');
    checkSubmitButton();
    
    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ============================================================================
// INITIALIZATION
// ============================================================================

/**
 * Initialize the application
 * 
 * This runs when the page loads
 * We ensure the submit button starts disabled
 */
function init() {
    checkSubmitButton(); // Ensure submit button is in correct initial state
}

// Run initialization when DOM is fully loaded
// DOMContentLoaded fires when HTML is parsed (faster than window.onload)
document.addEventListener('DOMContentLoaded', init);

