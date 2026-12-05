package com.kinguard.agent

import android.content.Context
import android.util.Log
import com.kinguard.core.web.BloomCategoryLookup
import com.kinguard.core.web.CategoryLookup
import com.kinguard.core.web.NoCategories
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.io.FileNotFoundException

/**
 * Loads the packed category Bloom filters from assets off the main thread. Until loaded (or if
 * the build has no pack) it answers "no categories", so lists and SafeSearch still work.
 */
class AssetCategoryLookup(context: Context, scope: CoroutineScope) : CategoryLookup {
    @Volatile private var delegate: CategoryLookup = NoCategories

    init {
        scope.launch(Dispatchers.IO) {
            try {
                context.assets.open(ASSET).use { delegate = BloomCategoryLookup.from(it) }
                Log.i(TAG, "category pack loaded: ${(delegate as BloomCategoryLookup).categories}")
            } catch (_: FileNotFoundException) {
                Log.i(TAG, "no $ASSET in this build; category blocking disabled")
            } catch (e: Exception) {
                Log.w(TAG, "category pack unreadable", e)
            }
        }
    }

    override fun categoriesFor(host: String): Set<String> = delegate.categoriesFor(host)

    private companion object {
        const val ASSET = "categories.kgcb"
        const val TAG = "Categories"
    }
}
