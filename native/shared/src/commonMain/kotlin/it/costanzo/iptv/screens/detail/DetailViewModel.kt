package it.costanzo.iptv.screens.detail

import androidx.lifecycle.ViewModel
import it.costanzo.iptv.data.MuseumObject
import it.costanzo.iptv.data.MuseumRepository
import kotlinx.coroutines.flow.Flow

class DetailViewModel(private val museumRepository: MuseumRepository) : ViewModel() {
    fun getObject(objectId: Int): Flow<MuseumObject?> =
        museumRepository.getObjectById(objectId)
}
