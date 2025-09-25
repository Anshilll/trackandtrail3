const express = require('express');
const { authenticateToken } = require('./auth');
const Emergency = require('../models/Emergency');
const User = require('../models/User');
const router = express.Router();

// Create emergency alert
router.post('/alert', authenticateToken, async (req, res) => {
  try {
    const {
      latitude,
      longitude,
      alertType,
      message,
      severity
    } = req.body;

    const emergency = new Emergency({
      userId: req.user.userId,
      location: {
        type: 'Point',
        coordinates: [longitude, latitude]
      },
      alertType: alertType || 'sos',
      message: message || 'Emergency Alert',
      severity: severity || 'high'
    });

    await emergency.save();

    // Get user for notification
    const user = await User.findById(req.user.userId)
      .select('profile.firstName profile.lastName digitalId emergencyContacts');

    // Simulate sending notifications to emergency contacts
    const notificationPromises = user.emergencyContacts.map(async (contact) => {
      // In a real application, you would send actual SMS/email notifications
      console.log(`Emergency notification sent to ${contact.name} (${contact.phone})`);
      
      return {
        contactId: contact._id,
        method: 'sms',
        status: 'sent',
        timestamp: new Date()
      };
    });

    const notifications = await Promise.all(notificationPromises);
    emergency.notifiedContacts = notifications;
    await emergency.save();

    res.status(201).json({
      success: true,
      message: 'Emergency alert created successfully',
      emergency: {
        id: emergency._id,
        alertType: emergency.alertType,
        severity: emergency.severity,
        status: emergency.status,
        timestamp: emergency.createdAt
      },
      notificationsSent: notifications.length
    });

  } catch (error) {
    console.error('Emergency alert error:', error);
    res.status(400).json({ error: error.message });
  }
});

// Get user's emergency history
router.get('/history', authenticateToken, async (req, res) => {
  try {
    const emergencies = await Emergency.find({ userId: req.user.userId })
      .sort({ createdAt: -1 })
      .limit(50);

    res.json({
      success: true,
      emergencies
    });

  } catch (error) {
    console.error('Get emergency history error:', error);
    res.status(400).json({ error: error.message });
  }
});

// Update emergency status (for authorities)
router.put('/alert/:id/status', authenticateToken, async (req, res) => {
  try {
    const { status, resolution } = req.body;
    const emergencyId = req.params.id;

    const emergency = await Emergency.findById(emergencyId);
    if (!emergency) {
      return res.status(404).json({ error: 'Emergency alert not found' });
    }

    emergency.status = status;
    emergency.respondedBy = req.user.userId;
    
    if (status === 'acknowledged') {
      emergency.responseTime = new Date();
    }

    if (status === 'resolved' && resolution) {
      emergency.resolution = {
        description: resolution,
        resolvedAt: new Date(),
        resolvedBy: req.user.userId
      };
    }

    await emergency.save();

    res.json({
      success: true,
      message: 'Emergency status updated successfully',
      emergency
    });

  } catch (error) {
    console.error('Update emergency status error:', error);
    res.status(400).json({ error: error.message });
  }
});

// Get active emergencies (for admin dashboard)
router.get('/active', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const activeEmergencies = await Emergency.find({
      status: { $in: ['active', 'acknowledged'] }
    })
    .populate('userId', 'profile.firstName profile.lastName digitalId phone')
    .sort({ createdAt: -1 });

    res.json({
      success: true,
      emergencies: activeEmergencies
    });

  } catch (error) {
    console.error('Get active emergencies error:', error);
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;