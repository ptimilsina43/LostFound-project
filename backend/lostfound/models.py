from django.db import models

class Item(models.Model):
    """
    Represents a lost or found item reported by a user.
    """
    
    # --- Choices ---
    
    ITEM_TYPE_CHOICES = [
        ('lost', 'Lost'),
        ('found', 'Found'),
    ]
    
    ITEM_STATUS_CHOICES = [
        ('reported', 'Reported'),
        ('resolved', 'Resolved'),
    ]

    # --- Core Item Fields (required from the React form) ---

    # Defines if the item was lost or found
    type = models.CharField(
        max_length=5, 
        choices=ITEM_TYPE_CHOICES
    )
    # Primary identifier/name of the item (e.g., "Red Backpack")
    title = models.CharField(max_length=200)
    # Detailed description (color, brand, distinguishing features)
    description = models.TextField()
    # Where the item was lost or found
    location = models.CharField(max_length=200)
    # The date the item was lost or found
    date = models.DateField()
    # User's contact information
    contact_email = models.EmailField()
    
    # --- Additional System/Default Fields (not required from the form) ---
    
    # The category of the item (e.g., "Electronics", "Clothing").
    # This default is set to resolve the 400 Bad Request error.
    category = models.CharField(
        max_length=50, 
        default='General' 
    ) 
    # The date the report was submitted to the system
    reported_date = models.DateTimeField(auto_now_add=True)
    # The status of the report (defaults to 'reported')
    status = models.CharField(
        max_length=10, 
        choices=ITEM_STATUS_CHOICES, 
        default='reported'
    )
    
    def __str__(self):
        # Human-readable string representation of the object
        return f"{self.get_type_display()} - {self.title} ({self.reported_date.strftime('%Y-%m-%d')})"

    class Meta:
        # Order items by the date they were reported (newest first)
        ordering = ['-reported_date']
