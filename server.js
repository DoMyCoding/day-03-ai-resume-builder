import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { OpenAI } from 'openai';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Initialize OpenAI
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

// ============================================================================
// ROUTES
// ============================================================================

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'AI Resume Builder API is running' });
});

// Generate Resume
app.post('/api/resume/generate', async (req, res) => {
  try {
    const {
      fullName,
      email,
      phone,
      summary,
      experience,
      education,
      skills,
      jobTitle,
      format = 'chronological'
    } = req.body;

    if (!fullName || !email || !jobTitle) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Prepare prompt for GPT-4
    const prompt = `
You are a professional resume writer. Create a compelling, ATS-optimized resume based on the following information:

Name: ${fullName}
Email: ${email}
Phone: ${phone}
Target Job Title: ${jobTitle}
Professional Summary: ${summary || 'Not provided'}

Experience:
${experience?.map(exp => `
- Position: ${exp.title}
  Company: ${exp.company}
  Duration: ${exp.startDate} to ${exp.endDate}
  Description: ${exp.description}
`).join('\n') || 'Not provided'}

Education:
${education?.map(edu => `
- Degree: ${edu.degree}
  School: ${edu.school}
  Year: ${edu.year}
  Details: ${edu.details}
`).join('\n') || 'Not provided'}

Skills:
${skills?.join(', ') || 'Not provided'}

Please generate a professional resume in ${format} format. Include:
1. A compelling professional summary
2. Well-structured experience section with impact-driven bullet points
3. Education section
4. Skills section with relevant keywords
5. Ensure ATS compatibility by using standard formatting

Format the output as a clean, readable resume.
    `;

    // Call OpenAI API
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4',
      messages: [
        {
          role: 'system',
          content: 'You are an expert professional resume writer who creates ATS-optimized, compelling resumes.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.7,
      max_tokens: parseInt(process.env.OPENAI_MAX_TOKENS) || 2000
    });

    const resumeContent = completion.choices[0].message.content;

    res.json({
      success: true,
      resume: {
        content: resumeContent,
        format: format,
        atsScore: calculateATSScore(resumeContent),
        generatedAt: new Date().toISOString()
      }
    });

  } catch (error) {
    console.error('Resume generation error:', error);
    res.status(500).json({
      error: 'Failed to generate resume',
      message: error.message
    });
  }
});

// Enhance Skills
app.post('/api/ai/enhance-skills', async (req, res) => {
  try {
    const { currentSkills, jobTitle, experience } = req.body;

    if (!currentSkills || !jobTitle) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const prompt = `
As a career development expert, suggest 5-10 additional skills that would complement these current skills for a ${jobTitle} position:

Current Skills: ${currentSkills.join(', ')}
${experience ? `Years of Experience: ${experience}` : ''}

Provide:
1. Suggested skills with brief descriptions
2. Why each skill is valuable for this role
3. Learning resources for each skill

Format as JSON array of objects with: { skill, description, importance, resources }
    `;

    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4',
      messages: [
        {
          role: 'system',
          content: 'You are a career coach who helps professionals identify and develop relevant skills.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.7,
      max_tokens: 1000
    });

    const suggestedSkills = completion.choices[0].message.content;

    res.json({
      success: true,
      suggestions: suggestedSkills
    });

  } catch (error) {
    console.error('Skill enhancement error:', error);
    res.status(500).json({
      error: 'Failed to enhance skills',
      message: error.message
    });
  }
});

// Improve Bullet Points
app.post('/api/ai/improve-bullets', async (req, res) => {
  try {
    const { bullets, jobTitle } = req.body;

    if (!bullets || !Array.isArray(bullets)) {
      return res.status(400).json({ error: 'Invalid bullets format' });
    }

    const prompt = `
Improve these resume bullet points for a ${jobTitle} position. Make them more impactful, quantifiable, and action-oriented:

${bullets.map((b, i) => `${i + 1}. ${b}`).join('\n')}

Return improved bullet points in the same format (numbered list).
    `;

    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4',
      messages: [
        {
          role: 'system',
          content: 'You are an expert resume writer who creates compelling, impactful bullet points.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.7,
      max_tokens: 800
    });

    const improvedBullets = completion.choices[0].message.content;

    res.json({
      success: true,
      improvedBullets: improvedBullets
    });

  } catch (error) {
    console.error('Bullet improvement error:', error);
    res.status(500).json({
      error: 'Failed to improve bullets',
      message: error.message
    });
  }
});

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function calculateATSScore(resumeContent) {
  let score = 100;
  
  // Check for common ATS issues
  if (!resumeContent) score -= 50;
  if (resumeContent.includes('image') || resumeContent.includes('graphic')) score -= 10;
  if (resumeContent.length < 200) score -= 20;
  if (resumeContent.length > 5000) score -= 10;
  
  // Check for good practices
  if (resumeContent.includes('achievement') || resumeContent.includes('accomplished')) score += 5;
  if (resumeContent.includes('quantif') || /\d+%/.test(resumeContent)) score += 5;
  if (resumeContent.includes('led') || resumeContent.includes('managed')) score += 5;
  
  return Math.max(0, Math.min(100, score));
}

// ============================================================================
// ERROR HANDLING
// ============================================================================

app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'An error occurred'
  });
});

app.get('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ============================================================================
// START SERVER
// ============================================================================

app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║         🤖 AI Resume Builder Server Started                ║
╠════════════════════════════════════════════════════════════╣
║ Server:     http://localhost:${PORT}                        ║
║ Environment: ${process.env.NODE_ENV || 'development'}                      ║
║ OpenAI Model: ${process.env.OPENAI_MODEL || 'gpt-4'}                       ║
╚════════════════════════════════════════════════════════════╝
  `);
});

export default app;
