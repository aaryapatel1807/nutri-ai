const express = require('express')
const router = express.Router()
const { authMiddleware } = require('../middleware/auth.middleware')
const { prisma } = require('../prisma.config')
const { validatePostContent, POST_MAX_LIKES } = require('../utils/limits')

// GET /api/posts - get all posts (community feed)
router.get('/', authMiddleware, async (req, res) => {
  try {
    const posts = await prisma.post.findMany({
      include: {
        user: { select: { id: true, name: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 50
    })
    res.json(posts)
  } catch (err) {
    console.error('Get posts error:', err.message)
    res.status(500).json({ error: 'Failed to fetch posts' })
  }
})

// GET /api/posts/mine - get current user's posts
router.get('/mine', authMiddleware, async (req, res) => {
  try {
    const posts = await prisma.post.findMany({
      where: { userId: req.userId },
      orderBy: { createdAt: 'desc' }
    })
    res.json(posts)
  } catch (err) {
    console.error('Get my posts error:', err.message)
    res.status(500).json({ error: 'Failed to fetch posts' })
  }
})

// POST /api/posts - create a post
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { content, image } = req.body
    // Server-side cap (Turn 11): the composer trims to 280 chars, but a
    // direct API call used to store any length. Same for the image URL.
    const { value, error } = validatePostContent(content)
    if (error) return res.status(400).json({ error })
    if (image !== undefined && image !== null && (typeof image !== 'string' || image.length > 2048))
      return res.status(400).json({ error: 'image must be a URL of 2048 characters or fewer' })

    const created = await prisma.post.create({
      data: { userId: req.userId, content: value, image: image || null }
    })
    // Return the post WITH its author — the feed renders post.user.name, and
    // returning the bare row made every fresh post show as "Anonymous"
    // until the next reload.
    const post = await prisma.post.findUnique({
      where: { id: created.id },
      include: { user: { select: { id: true, name: true } } }
    })
    res.status(201).json(post)
  } catch (err) {
    console.error('Create post error:', err.message)
    res.status(500).json({ error: 'Failed to create post' })
  }
})

// POST /api/posts/:id/like - like a post
router.post('/:id/like', authMiddleware, async (req, res) => {
  try {
    const existing = await prisma.post.findUnique({ where: { id: req.params.id } })
    if (!existing) return res.status(404).json({ error: 'Post not found' })
    // Total cap (Turn 11): likes are an unbounded increment and there is
    // no per-user Like table, so a spam loop could inflate a count
    // forever. The cap bounds the damage; per-user kudos needs a schema
    // change and is a follow-up, not this turn.
    if ((existing.likes || 0) >= POST_MAX_LIKES)
      return res.status(400).json({ error: 'This post has reached the maximum number of kudos' })
    const post = await prisma.post.update({
      where: { id: req.params.id },
      data: { likes: { increment: 1 } }
    })
    res.json(post)
  } catch (err) {
    console.error('Like post error:', err.message)
    res.status(500).json({ error: 'Failed to like post' })
  }
})

// DELETE /api/posts/:id - delete a post (only own posts)
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const post = await prisma.post.findUnique({ where: { id: req.params.id } })
    if (!post) return res.status(404).json({ error: 'Post not found' })
    if (post.userId !== req.userId) return res.status(403).json({ error: 'Not your post' })

    await prisma.post.delete({ where: { id: req.params.id } })
    res.json({ message: 'Post deleted' })
  } catch (err) {
    console.error('Delete post error:', err.message)
    res.status(500).json({ error: 'Failed to delete post' })
  }
})

module.exports = router
